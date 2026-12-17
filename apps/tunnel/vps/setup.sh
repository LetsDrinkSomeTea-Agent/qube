#!/bin/sh
# Richtet den VPS als Tunnel-Companion für qube ein (Debian/Ubuntu, als root):
# WireGuard-Gegenstelle + nftables-Weiterleitung der Spielports (und optional Web 80/443) an qube
# (Absender-IP bleibt erhalten).
# Am Ende steht ein Verbindungscode (Zeile qt1_...), den man in der qube-Weboberfläche einfügt.
#
#   curl -fsSL <url> | sudo sh
#
# Optionen als Umgebungsvariablen (funktioniert auch über die Pipe, z. B. `curl ... | sudo ROTATE=1 sh`):
#   VPS_HOST=<IP oder Name>   Adresse für den Code (Standard: Quell-IP der Default-Route).
#                             Hinter 1:1-NAT (AWS, Oracle Cloud, ...) die öffentliche IP setzen:
#                             die ermittelte ist dort privat und von außen nicht erreichbar.
#   PORT_RANGE=25000-25099    weitergeleitete Spielports (TCP+UDP)
#   LISTEN_PORT=25100         WireGuard-Port (UDP), außerhalb von PORT_RANGE
#   WAN_IF=<Schnittstelle>    Standard: Schnittstelle der Default-Route
#   WEB=auto|dnat|proxy|off   Web-Verkehr (80/443) zu qubes Traefik; Standard auto:
#                               dnat   80/443 werden wie die Spielports weitergeleitet (nur wenn beide frei sind)
#                               proxy  80/443 sind belegt: ein vorhandener Reverse-Proxy muss weitergeben
#                                      (TLS-Passthrough per SNI mit PROXY-Protokoll v2, siehe apps/tunnel/README.md)
#                               off    kein Web-Verkehr
#                             Die Wahl wird in /etc/wireguard/qube-web gemerkt (bleibt beim erneuten Lauf stabil,
#                             sonst ändert sich der Code); nur ein ausdrücklich gesetztes WEB ändert sie.
#   ROTATE=1                  neuen Schlüssel für qube erzeugen (alter Code wird ungültig); auch `sh setup.sh --rotate`
#
# Erneutes Ausführen ändert nichts am Code: die Schlüssel bleiben, es werden nur Regeln erneuert.
# Die Ports müssen in einer Provider-Firewall freigegeben sein (PORT_RANGE TCP+UDP, LISTEN_PORT UDP, bei WEB=dnat TCP 80+443).
# Entfernen: systemctl disable --now wg-quick@wg-qube; rm /etc/wireguard/wg-qube.conf /etc/wireguard/qube*
#
# Alles steht in main und wird erst in der letzten Zeile aufgerufen: bricht `curl | sh` mittendrin
# ab, führt die Shell kein halbes Skript aus.
set -eu

fail() { echo "qube-setup: $*" >&2; exit 1; }

# Ganze Zahl 1-65535 ohne führende Null.
is_port() {
  case "$1" in ''|*[!0-9]*|0*) return 1 ;; esac
  [ "${#1}" -le 5 ] && [ "$1" -le 65535 ]
}

# Privater Bereich (10/8, 172.16/12, 192.168/16, 100.64/10): von außen nicht erreichbar.
is_private_ipv4() {
  case "$1" in
    10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*) return 0 ;;
    100.6[4-9].*|100.[7-9][0-9].*|100.1[01][0-9].*|100.12[0-7].*) return 0 ;;
  esac
  return 1
}

# Liest `ss -Hltn`-Zeilen (Spalte 4 = lokale Adresse:Port) und ist wahr, wenn TCP 80 oder 443 belegt ist.
web_ports_busy() {
  awk '{ n = split($4, a, ":"); if (a[n] == "80" || a[n] == "443") found = 1 } END { exit !found }'
}

# Lauschende TCP-Sockets im Format von `ss -Hltn`; ohne ss (selten) aus /proc/net/tcp{,6}: Zustand 0A = LISTEN.
listening_tcp() {
  if command -v ss >/dev/null 2>&1; then
    ss -Hltn
  else
    # nur die beiden Web-Ports (hex 0050 = 80, 01BB = 443), mawk kennt kein strtonum
    awk '$4 == "0A" { port = substr($2, index($2, ":") + 1); if (port == "0050") print "LISTEN 0 0 *:80 *:*"; if (port == "01BB") print "LISTEN 0 0 *:443 *:*" }' /proc/net/tcp /proc/net/tcp6 2>/dev/null
  fi
}

# Web-Modus: ausdrückliches WEB (außer auto) gilt, sonst der gemerkte, sonst Erkennung.
# Der Modus wird gemerkt, damit ein erneuter Lauf dieselbe Konfiguration erzeugt (stabiler Code)
# statt neu zu raten. Risiko: kommt später ein Webserver auf dem VPS dazu, leitet die dnat-Regel
# 80/443 weiter an ihm vorbei – dann einmal mit WEB=auto erneut ausführen.
choose_web_mode() {
  mode=${WEB:-}
  [ -n "$mode" ] || mode=$(cat /etc/wireguard/qube-web 2>/dev/null || true)
  case "$mode" in
    dnat|proxy|off) ;;
    ''|auto) if listening_tcp | web_ports_busy; then mode=proxy; else mode=dnat; fi ;;
    *) fail "WEB '$mode' unbekannt (möglich: auto, dnat, proxy, off)" ;;
  esac
  echo "$mode"
}

check_ports() {
  case "$PORT_RANGE" in
    *-*-*) fail "PORT_RANGE muss wie 25000-25099 aussehen" ;;
    *-*) ;;
    *) fail "PORT_RANGE muss wie 25000-25099 aussehen" ;;
  esac
  range_from=${PORT_RANGE%%-*}
  range_to=${PORT_RANGE#*-}
  if ! is_port "$range_from" || ! is_port "$range_to"; then
    fail "PORT_RANGE '$PORT_RANGE': beide Enden müssen Ports von 1 bis 65535 sein (wie 25000-25099)"
  fi
  [ "$range_from" -le "$range_to" ] || fail "PORT_RANGE '$PORT_RANGE': der erste Port ist größer als der letzte"
  is_port "$LISTEN_PORT" || fail "LISTEN_PORT '$LISTEN_PORT' muss ein Port von 1 bis 65535 sein"
  if [ "$LISTEN_PORT" -ge "$range_from" ] && [ "$LISTEN_PORT" -le "$range_to" ]; then
    fail "LISTEN_PORT $LISTEN_PORT liegt in PORT_RANGE $PORT_RANGE, bitte einen anderen Port wählen"
  fi
}

main() {
  for arg in "$@"; do
    case "$arg" in
      --rotate) ROTATE=1 ;;
      *) fail "unbekannte Option '$arg' (möglich: --rotate)" ;;
    esac
  done

  PORT_RANGE=${PORT_RANGE:-25000-25099}
  LISTEN_PORT=${LISTEN_PORT:-25100}
  ROTATE=${ROTATE:-}
  WAN_IF=${WAN_IF:-$(ip -4 route show default | awk '{for (i = 1; i < NF; i++) if ($i == "dev") print $(i + 1); exit}')}
  VPS_HOST=${VPS_HOST:-$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1); exit}')}

  [ "$(id -u)" = 0 ] || fail "bitte als root ausführen (sudo)"
  [ -n "$WAN_IF" ] || fail "WAN_IF nicht erkannt, bitte setzen"
  [ -n "$VPS_HOST" ] || fail "Adresse des VPS nicht erkannt, bitte VPS_HOST setzen"
  case "$VPS_HOST" in *[!A-Za-z0-9.-]*) fail "VPS_HOST '$VPS_HOST' ist keine IP und kein Hostname" ;; esac
  check_ports
  WEB_MODE=$(choose_web_mode)

  DEBIAN_FRONTEND=noninteractive apt-get install -y -q wireguard-tools nftables >/dev/null </dev/null
  umask 077
  mkdir -p /etc/wireguard
  # qube.key gehört dem VPS, qube-peer.key ist der private Schlüssel für qube (steht im Code)
  [ -f /etc/wireguard/qube.key ] || wg genkey > /etc/wireguard/qube.key
  if [ -n "$ROTATE" ] || [ ! -f /etc/wireguard/qube-peer.key ]; then
    wg genkey > /etc/wireguard/qube-peer.key
  fi
  VPS_PUBLIC=$(wg pubkey < /etc/wireguard/qube.key)
  QUBE_PRIVATE=$(cat /etc/wireguard/qube-peer.key)
  QUBE_PUBLIC=$(wg pubkey < /etc/wireguard/qube-peer.key)

  # Web 80/443 (nur TCP, kein HTTP/3) wie die Spielports per DNAT; bei proxy/off keine Regel
  WEB_RULE=""
  [ "$WEB_MODE" != dnat ] || WEB_RULE="iifname \"$WAN_IF\" tcp dport { 80, 443 } dnat to 10.77.0.2"
  printf '%s\n' "$WEB_MODE" > /etc/wireguard/qube-web

  # forward: policy accept, damit andere Dienste auf dem VPS (Docker, VPNs) unberührt bleiben;
  # verworfen wird nur, was neu in den Tunnel will und nicht von unseren Spielport-Regeln kommt.
  # Verkehr aus dem Tunnel heraus ist erlaubt (policy), Antworten ebenfalls (established).
  cat > /etc/wireguard/qube-nat.nft <<NFT
# qube Tunnel-Companion: Spielports unverändert (echte Spieler-IP) in den Tunnel,
# ausgehender Verkehr von qube über die VPS-IP. Geladen von wg-quick@wg-qube.
table ip qube {
  chain prerouting {
    type nat hook prerouting priority dstnat;
    iifname "$WAN_IF" meta l4proto { tcp, udp } th dport $PORT_RANGE dnat to 10.77.0.2
    $WEB_RULE
  }
  chain postrouting {
    type nat hook postrouting priority srcnat;
    ip saddr 10.77.0.0/24 oifname "$WAN_IF" masquerade
  }
  chain forward {
    type filter hook forward priority filter; policy accept;
    tcp flags syn tcp option maxseg size set rt mtu
    ct state established,related accept
    # Nur DNAT-Verbindungen hinein, aus dem Tunnel nur ins Internet (nicht zu anderen Diensten des VPS)
    # ct status ist eine Bitmaske: "!= dnat" wäre ein Vergleich des ganzen Werts, daher erst erlauben, dann verwerfen
    oifname "wg-qube" ct status dnat accept
    oifname "wg-qube" ct state new drop
    iifname "wg-qube" oifname != "$WAN_IF" drop
  }
}
NFT

  cat > /etc/wireguard/wg-qube.conf <<WG
[Interface]
Address = 10.77.0.1/24
ListenPort = $LISTEN_PORT
PostUp = wg set %i private-key /etc/wireguard/qube.key; sysctl -q -w net.ipv4.ip_forward=1; nft -f /etc/wireguard/qube-nat.nft
PreDown = nft delete table ip qube

[Peer]
PublicKey = $QUBE_PUBLIC
AllowedIPs = 10.77.0.2/32
WG

  systemctl enable wg-quick@wg-qube >/dev/null 2>&1 </dev/null
  systemctl restart wg-quick@wg-qube </dev/null

  # Code: qt1_ + base64url(JSON); die Schlüssel enthalten nur Zeichen, die in JSON ohne Maskierung stehen dürfen
  CODE="qt1_$(printf '{"endpoint":"%s:%s","peerPublicKey":"%s","privateKey":"%s","portRange":"%s","web":"%s"}' \
    "$VPS_HOST" "$LISTEN_PORT" "$VPS_PUBLIC" "$QUBE_PRIVATE" "$PORT_RANGE" "$WEB_MODE" | base64 -w0 | tr '+/' '-_' | tr -d '=')"

  [ -z "$ROTATE" ] || echo "Neuer Schlüssel für qube erzeugt: der bisherige Code ist ungültig, bitte den neuen einfügen."
  echo
  echo "Fertig. Verbindungscode (enthält den privaten Schlüssel für qube, nicht weitergeben):"
  echo
  echo "$CODE"
  echo
  echo "Im qube-Web unter Tunnel einfügen."
  if is_private_ipv4 "$VPS_HOST"; then
    echo
    echo "ACHTUNG: Die Adresse $VPS_HOST im Code ist privat und von außen nicht erreichbar."
    echo "  Hinter 1:1-NAT (AWS, Oracle Cloud, ...) das Skript mit der öffentlichen IP wiederholen:"
    echo "  curl ... | sudo VPS_HOST=<öffentliche IP> sh   (Schlüssel und Regeln bleiben, nur der Code ändert sich)"
  fi
  echo "Firewall des VPS (beim Provider, falls vorhanden) freigeben:"
  echo "  TCP + UDP  $PORT_RANGE   (Spielports)"
  echo "  UDP        $LISTEN_PORT   (WireGuard)"
  [ "$WEB_MODE" != dnat ] || echo "  TCP        80, 443   (Web, Weboberfläche und Browserspiele)"
  if [ "$WEB_MODE" = proxy ]; then
    echo
    echo "Web-Verkehr: TCP 80/443 sind auf diesem VPS schon belegt, daher wird er nicht automatisch weitergeleitet."
    echo "  Der vorhandene Reverse-Proxy muss die qube-Namen weitergeben:"
    echo "    HTTPS: TLS-Passthrough (SNI) mit PROXY-Protokoll v2 an 10.77.0.2:443"
    echo "    HTTP:  nach Host-Header an 10.77.0.2:80"
    echo "  Beispiele und Einzelheiten: apps/tunnel/README.md, Abschnitt 'Ports 80/443 auf dem VPS belegt'."
  fi
}

main "$@"
