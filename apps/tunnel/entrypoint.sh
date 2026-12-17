#!/bin/sh
# Baut den WireGuard-Tunnel zum VPS auf und leitet den Verkehr des Tunnel-Netzes (Game-Server)
# darüber: Antworten an Spieler und ausgehende Verbindungen (Steam-Serverliste) laufen über die
# VPS-IP. Ziele im LAN/privaten Netzen bleiben direkt erreichbar. Zusätzlich laufen Antworten auf
# alle Verbindungen, die über den Tunnel hereinkommen, wieder durch den Tunnel zurück (auch von
# Containern außerhalb des Tunnel-Netzes, z. B. Traefik für 80/443). Beim Stoppen wird alles
# entfernt; ohne Tunnel fällt das Routing auf die normale Route des Hosts zurück.
set -eu

IFACE=${QUBE_TUNNEL_INTERFACE:-wg-qube}
TABLE=${QUBE_TUNNEL_TABLE:-77}
SUBNET=${QUBE_TUNNEL_SUBNET:-172.31.77.0/24}
ADDRESS=${QUBE_TUNNEL_ADDRESS:-10.77.0.2/24}
MTU=${QUBE_TUNNEL_MTU:-1420}
MARK=0x77
PRIVATE_NETS="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10"

fail() { echo "qube-tunnel: $*" >&2; exit 1; }
[ -n "${QUBE_TUNNEL_ENDPOINT:-}" ] || fail "QUBE_TUNNEL_ENDPOINT fehlt (vps.example.org:25100)"
[ -n "${QUBE_TUNNEL_PEER_PUBLIC_KEY:-}" ] || fail "QUBE_TUNNEL_PEER_PUBLIC_KEY fehlt (öffentlicher Schlüssel des VPS)"
[ -n "${QUBE_TUNNEL_PRIVATE_KEY:-}" ] || fail "QUBE_TUNNEL_PRIVATE_KEY fehlt (wg genkey)"

rules() { # $1 = add|del
  pref=1000
  for net in $PRIVATE_NETS; do
    ip rule "$1" pref "$pref" from "$SUBNET" to "$net" lookup main 2>/dev/null || true
    pref=$((pref + 1))
  done
  ip rule "$1" pref 1100 from "$SUBNET" lookup "$TABLE" 2>/dev/null || true
  ip rule "$1" pref 1050 fwmark "$MARK/$MARK" lookup "$TABLE" 2>/dev/null || true
}

# Antworten auf Verbindungen, die über den Tunnel hereinkamen, zurück in den Tunnel (Connmark):
# Die Verbindung bekommt beim ersten Paket aus dem Tunnel eine ct mark; Pakete derselben
# Verbindung aus anderen Richtungen (Antworten eines Containers) bekommen daraus die Paketmarke,
# die ip rule 1050 in die Tunnel-Tabelle lenkt. Eingehende Pakete vom Tunnel selbst dürfen die
# Paketmarke nicht erhalten (iifname !=), sonst würden sie zurück in den Tunnel statt zum Ziel geroutet.
# Die Marken werden nur um die eigenen Bits ($MARK) ergänzt bzw. mit Maske verglichen, damit Marken
# anderer Dienste (Docker, andere Regeln) weder überschrieben noch fälschlich erkannt werden.
marking() { # $1 = add|del
  if [ "$1" = add ]; then
    nft -f - <<NFT
table ip qube_tunnel {
  chain pre {
    type filter hook prerouting priority mangle; policy accept;
    iifname "$IFACE" ct mark set ct mark or $MARK
    iifname != "$IFACE" ct mark and $MARK == $MARK meta mark set meta mark or $MARK
  }
}
NFT
  else
    nft delete table ip qube_tunnel 2>/dev/null || true
  fi
}

cleanup() {
  echo "qube-tunnel: entferne $IFACE und Routing-Regeln"
  rules del
  marking del
  ip route flush table "$TABLE" 2>/dev/null || true
  ip link del "$IFACE" 2>/dev/null || true
  exit 0
}

# Reste eines abgebrochenen Laufs
rules del
marking del
ip link del "$IFACE" 2>/dev/null || true

ip link add "$IFACE" type wireguard \
  || fail "WireGuard-Schnittstelle nicht möglich (Kernelmodul wireguard auf dem Host laden: modprobe wireguard)"
trap cleanup INT TERM

key=$(mktemp)
printf '%s\n' "$QUBE_TUNNEL_PRIVATE_KEY" > "$key"
wg set "$IFACE" private-key "$key" \
  peer "$QUBE_TUNNEL_PEER_PUBLIC_KEY" endpoint "$QUBE_TUNNEL_ENDPOINT" \
  allowed-ips 0.0.0.0/0 persistent-keepalive 25
rm -f "$key"
ip addr add "$ADDRESS" dev "$IFACE"
ip link set "$IFACE" mtu "$MTU" up
ip route replace default dev "$IFACE" table "$TABLE"
rules add
marking add

echo "qube-tunnel: $IFACE ($ADDRESS) -> $QUBE_TUNNEL_ENDPOINT, Netz $SUBNET über Tabelle $TABLE"

# Läuft bis zum Stopp; meldet einmal pro Minute, ob der Tunnel steht.
last=""
while :; do
  sleep 60 & wait $! || true
  hs=$(wg show "$IFACE" latest-handshakes | awk '{print $2}')
  now=$(date +%s)
  if [ -n "$hs" ] && [ "$hs" -gt 0 ] && [ $((now - hs)) -lt 180 ]; then state=verbunden; else state="kein Handshake"; fi
  [ "$state" = "$last" ] || echo "qube-tunnel: $state"
  last=$state
done
