# Tunnel-Companion – Spieler ohne Portfreigabe zu Hause

Spieler verbinden sich mit einem VPS. Der leitet die Spielports per WireGuard an qube weiter.
Die **echte Spieler-IP bleibt erhalten** (Bans, Logs); Antworten und ausgehender Verkehr der
Server (z. B. Anmeldung bei der Steam-Serverliste) laufen über die VPS-IP.

```
Spieler ──► VPS:25000-25099 ──(WireGuard, UDP 25100)──► qube-Host ──► Game-Server (Netz qube-tunnel)
```

- **VPS:** nftables leitet die ganze Portspanne per DNAT in den Tunnel weiter. Kein Dienst,
  keine Pflege; was qube nicht belegt, wird abgewiesen.
- **qube-Host:** Dienst `tunnel` (Compose-Profil) baut den Tunnel auf. Alle Server außer Web-Spielen
  hinter Traefik laufen im Docker-Netz `qube-tunnel`; dessen Verkehr geht per Policy-Routing über den
  Tunnel. Ziele in privaten Netzen (LAN) bleiben direkt erreichbar, Spieler zu Hause können also auch
  `LAN-IP:Port` nutzen.
- **Ports:** Mit `QUBE_PORT_RANGE` vergibt qube nur Ports aus der Spanne, VPS-Port = Port bei qube.
  Spiele, die ihren Port an Clients melden (Valheim, Factorio), lauschen schon auf dem Host-Port.

## Einrichtung

1. Schlüssel für qube: `wg genkey | tee qube.key | wg pubkey`
2. Auf dem VPS (root): `QUBE_PUBLIC_KEY=<pubkey> sh apps/tunnel/vps/setup.sh`
   Am Ende gibt das Skript die Werte für die `.env` aus.
3. Provider-Firewall des VPS: Portspanne TCP+UDP und UDP 25100 freigeben.
4. `.env` bei qube:
   ```
   COMPOSE_PROFILES=tunnel
   QUBE_TUNNEL_ENDPOINT=<vps>:25100
   QUBE_TUNNEL_PEER_PUBLIC_KEY=<aus setup.sh>
   QUBE_TUNNEL_PRIVATE_KEY=<qube.key>
   QUBE_PORT_RANGE=25000-25099
   QUBE_GAME_HOST=play.example.org   # A-Record auf den VPS
   ```
5. `docker compose up -d --build`; `docker logs qube-tunnel` meldet „verbunden“.
6. Optional SRV-Records (Minecraft Java ohne Port): `QUBE_DNS_PROVIDER=hetzner`, `QUBE_DNS_ZONE=example.org`,
   `HETZNER_API_TOKEN`; `QUBE_GAME_HOST` muss dann ein Hostname sein. Neue Minecraft-Server bekommen
   `<name>.DOMAIN` als Adresse (SRV → `QUBE_GAME_HOST:Port`).

Der Host braucht das WireGuard-Kernelmodul (`modprobe wireguard`, ab Linux 5.6 enthalten).

## Grenzen

- Neue Server und Server, deren Einstellungen geändert werden, landen im Tunnel-Netz. Ältere Server
  behalten ihre Ports; liegen sie außerhalb der Spanne, sind sie über den VPS nicht erreichbar.
- Steht der Tunnel nicht, haben getunnelte Server kein Internet (z. B. Download beim Start).
- Spiele mit fest eingebautem Port außerhalb der Spanne können nur einmal laufen und brauchen eine
  eigene Freigabe; aktuell betrifft das keines der Spiele in qube.
- Feste Adressen: VPS `10.77.0.1`, qube `10.77.0.2` (`QUBE_TUNNEL_ADDRESS`), Docker-Netz
  `172.31.77.0/24` (`QUBE_TUNNEL_SUBNET`), Routing-Tabelle 77.
