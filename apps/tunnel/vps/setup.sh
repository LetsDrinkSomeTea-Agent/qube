#!/bin/sh
# Richtet den VPS als Tunnel-Companion für qube ein (Debian/Ubuntu, als root):
# WireGuard-Gegenstelle + nftables-Weiterleitung der Spielports an qube (Absender-IP bleibt erhalten).
#
#   QUBE_PUBLIC_KEY=<öffentlicher Schlüssel des qube-Hosts> sh setup.sh
#
# Optional: PORT_RANGE=25000-25099  LISTEN_PORT=25100  WAN_IF=<automatisch>
# Die Ports müssen in einer Provider-Firewall freigegeben sein (PORT_RANGE TCP+UDP, LISTEN_PORT UDP).
# Entfernen: systemctl disable --now wg-quick@wg-qube; rm /etc/wireguard/wg-qube.conf /etc/wireguard/qube-*
set -eu

: "${QUBE_PUBLIC_KEY:?QUBE_PUBLIC_KEY setzen (wg pubkey des qube-Hosts)}"
PORT_RANGE=${PORT_RANGE:-25000-25099}
LISTEN_PORT=${LISTEN_PORT:-25100}
WAN_IF=${WAN_IF:-$(ip -4 route show default | awk '{for (i = 1; i < NF; i++) if ($i == "dev") print $(i + 1); exit}')}
[ -n "$WAN_IF" ] || { echo "WAN_IF nicht erkannt, bitte setzen" >&2; exit 1; }

DEBIAN_FRONTEND=noninteractive apt-get install -y -q wireguard-tools nftables >/dev/null
umask 077
[ -f /etc/wireguard/qube.key ] || wg genkey > /etc/wireguard/qube.key

cat > /etc/wireguard/qube-nat.nft <<NFT
# qube Tunnel-Companion: Spielports unverändert (echte Spieler-IP) in den Tunnel,
# ausgehender Verkehr von qube über die VPS-IP. Geladen von wg-quick@wg-qube.
table ip qube {
  chain prerouting {
    type nat hook prerouting priority dstnat;
    iifname "$WAN_IF" meta l4proto { tcp, udp } th dport $PORT_RANGE dnat to 10.77.0.2
  }
  chain postrouting {
    type nat hook postrouting priority srcnat;
    ip saddr 10.77.0.0/24 oifname "$WAN_IF" masquerade
  }
  chain forward {
    type filter hook forward priority filter; policy drop;
    tcp flags syn tcp option maxseg size set rt mtu
    ct state established,related accept
    iifname "wg-qube" oifname "$WAN_IF" accept
    iifname "$WAN_IF" oifname "wg-qube" ct status dnat accept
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
PublicKey = $QUBE_PUBLIC_KEY
AllowedIPs = 10.77.0.2/32
WG

systemctl enable wg-quick@wg-qube >/dev/null 2>&1
systemctl restart wg-quick@wg-qube
echo "Fertig. Für die .env von qube:"
echo "  QUBE_TUNNEL_PEER_PUBLIC_KEY=$(wg pubkey < /etc/wireguard/qube.key)"
echo "  QUBE_TUNNEL_ENDPOINT=<IP oder Name dieses VPS>:$LISTEN_PORT"
echo "  QUBE_PORT_RANGE=$PORT_RANGE"
