# qube-tunnel: WireGuard zum VPS + Policy-Routing für das Tunnel-Netz der Game-Server.
# Läuft mit network_mode: host und NET_ADMIN (siehe docker-compose.yml, Profil "tunnel").
FROM alpine:3.22
RUN apk add --no-cache wireguard-tools-wg iproute2
COPY entrypoint.sh /entrypoint.sh
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
