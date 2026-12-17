# Tunnel-Companion – Spieler ohne Portfreigabe zu Hause

Spieler verbinden sich mit einem VPS. Der leitet die Spielports per WireGuard an qube weiter.
Die **echte Spieler-IP bleibt erhalten** (Bans, Logs); Antworten und ausgehender Verkehr der
Server (z. B. Anmeldung bei der Steam-Serverliste) laufen über die VPS-IP.

```
Spieler ──► VPS:25000-25099 ──(WireGuard, UDP 25100)──► qube-Host ──► Game-Server (Netz qube-tunnel)
```

## Einrichtung (Weboberfläche → Tunnel)

Die Seite **Tunnel** führt durch alle Schritte:

1. Auf dem VPS (Debian/Ubuntu, root) den angezeigten Befehl ausführen:
   `curl -fsSL https://raw.githubusercontent.com/zaroc-dev/qube/master/apps/tunnel/vps/setup.sh | sudo sh`
   Das Skript richtet WireGuard und die Weiterleitung ein und gibt einen **Verbindungscode** `qt1_…` aus.
   Erneut ausführen zeigt denselben Code; `ROTATE=1` erzeugt neue Schlüssel für qube.
2. In der Firewall des VPS-Anbieters freigeben: Portspanne TCP+UDP und den WireGuard-Port (UDP).
3. Code in qube einfügen, **Connect**. Der Status springt auf *connected*, sobald der Tunnel steht.

Optionen des Skripts (als Umgebungsvariablen, z. B. `curl … | sudo PORT_RANGE=26000-26049 sh`):
`PORT_RANGE` (Standard `25000-25099`), `LISTEN_PORT` (`25100`), `VPS_HOST` (öffentliche Adresse, nötig
hinter 1:1-NAT wie bei AWS/Oracle), `WAN_IF` (Netzwerkschnittstelle), `ROTATE=1`.

**Adresse für Spieler:** Ohne Angabe legt qube bei aktiver DNS-Automatik (`QUBE_DNS_PROVIDER`) selbst
`play.<DOMAIN>` als A-Record auf den VPS an, sonst wird die VPS-Adresse angezeigt. Ein eigener Name
braucht einen A-Record auf den VPS. Mit Hostname bekommen Minecraft-Java-Server SRV-Records und sind
unter `<name>.<DOMAIN>` ohne Port erreichbar.

## Wie es funktioniert

- **VPS:** nftables leitet die ganze Portspanne per DNAT in den Tunnel (Absender bleibt erhalten),
  ausgehender Verkehr aus dem Tunnel wird maskiert. Kein Dienst außer `wg-quick@wg-qube`, nichts zu pflegen.
  Entfernen: `systemctl disable --now wg-quick@wg-qube` und `/etc/wireguard/wg-qube.conf`, `qube*` löschen.
- **qube-Host:** Die API speichert den Code in `QUBE_CONFIG_DIR/tunnel.json` (0600) und startet den
  Container `qube-tunnel` aus ihrem eigenen Image (Host-Netz, `NET_ADMIN`, `entrypoint.sh`): WireGuard-Schnittstelle
  `wg-qube` und Policy-Routing für das Docker-Netz `qube-tunnel` (Tabelle 77). Ziele in privaten Netzen (LAN)
  bleiben direkt erreichbar. Beim Stoppen entfernt der Container Schnittstelle und Regeln wieder.
- **Server:** Alle neuen Server außer Web-Spielen hinter Traefik kommen ins Netz `qube-tunnel` und bekommen
  nur Ports aus der Spanne (VPS-Port = Port bei qube). Spiele, die ihren Port an Clients melden
  (Valheim, Factorio), lauschen schon auf dem Host-Port.

Der qube-Host braucht das WireGuard-Kernelmodul (ab Linux 5.6 enthalten).

## Grenzen

- Server von vor dem Tunnel behalten ihre Ports; liegen sie außerhalb der Spanne, sind sie über den VPS nicht
  erreichbar (die Seite Tunnel listet sie auf).
- Steht der Tunnel nicht, haben getunnelte Server kein Internet (z. B. Download beim Start).
- Spiele mit fest eingebautem Port außerhalb der Spanne können nur einmal laufen und brauchen eine
  eigene Freigabe; aktuell betrifft das keines der Spiele in qube.
- Läuft auf dem VPS Docker, verwirft dessen FORWARD-Kette (iptables, `policy drop`) unter Umständen den
  Tunnelverkehr; dann in `DOCKER-USER` erlauben: `iptables -I DOCKER-USER -i wg-qube -j ACCEPT` und
  `iptables -I DOCKER-USER -o wg-qube -j ACCEPT`.
- Feste Adressen: VPS `10.77.0.1`, qube `10.77.0.2`, Docker-Netz `172.31.77.0/24` (`QUBE_TUNNEL_SUBNET`).
