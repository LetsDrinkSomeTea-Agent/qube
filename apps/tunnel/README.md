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
2. In der Firewall des VPS-Anbieters freigeben: Portspanne TCP+UDP, den WireGuard-Port (UDP) und TCP 80/443
   (die genauen Werte gibt das Skript aus).
3. Code in qube einfügen, **Connect**. Der Status springt auf *connected*, sobald der Tunnel steht.

Optionen des Skripts (als Umgebungsvariablen, z. B. `curl … | sudo PORT_RANGE=26000-26049 sh`):
`PORT_RANGE` (Standard `25000-25099`), `LISTEN_PORT` (`25100`), `VPS_HOST` (öffentliche Adresse, nötig
hinter 1:1-NAT wie bei AWS/Oracle), `WAN_IF` (Netzwerkschnittstelle), `ROTATE=1`.

**Adresse für Spieler:** Ohne Angabe legt qube bei aktiver DNS-Automatik (`QUBE_DNS_PROVIDER`) selbst
`play.<DOMAIN>` als A-Record auf den VPS an, sonst wird die VPS-Adresse angezeigt. Ein eigener Name
braucht einen A-Record auf den VPS. Mit Hostname bekommen Minecraft-Java-Server SRV-Records und sind
unter `<name>.<DOMAIN>` ohne Port erreichbar.

## Weboberfläche und Browserspiele (80/443)

Auch HTTP/HTTPS läuft durch den Tunnel: `DOMAIN` und `*.DOMAIN` zeigen auf den VPS (mit DNS-Automatik legt
qube die Einträge beim Verbinden selbst an und stellt die alten beim Trennen wieder her). Die alten Werte stehen
vor jeder Änderung in `QUBE_CONFIG_DIR/dns-backup.json` und bleiben dort, bis das Zurücksetzen geklappt hat
(sonst neuer Versuch beim nächsten Start). Traefik von qube
bekommt die Verbindungen mit echter Client-IP und holt das Zertifikat weiter per DNS-01.

Das Skript wählt den Weg beim ersten Lauf (`WEB=auto`, fest mit `WEB=dnat|proxy|off`) und merkt ihn sich, damit
der Code gleich bleibt. Kommt später ein Webserver auf dem VPS dazu, `WEB=auto` erneut ausführen.
Traefik von qube muss auf dem Host auf 80/443 lauschen (bei abweichenden `TRAEFIK_HTTP_PORT`/`TRAEFIK_HTTPS_PORT`
die Ziele in der Proxy-Konfiguration anpassen; `dnat` geht nur mit 80/443).

- **Ports 80/443 auf dem VPS frei → `dnat`:** nftables leitet sie wie die Spielports an qube weiter.
- **Ports 80/443 auf dem VPS belegt → `proxy`:** Ein vorhandener Webserver auf dem VPS muss die Namen von qube
  unverändert durchreichen (TLS-Passthrough nach SNI, PROXY-Protokoll v2 für die echte IP).

### Ports 80/443 auf dem VPS belegt

Beispiel für Traefik v3 auf dem VPS (dynamische Konfiguration; `qube.example.org` = `DOMAIN`). qube nimmt
das PROXY-Protokoll nur von `10.77.0.1` an (Compose, Entrypoints `web`/`websecure`).

```yaml
tcp:
  routers:
    qube:
      entryPoints: [websecure]
      rule: HostSNI(`qube.example.org`) || HostSNIRegexp(`^.+\.qube\.example\.org$`)
      tls:
        passthrough: true
      service: qube
  services:
    qube:
      loadBalancer:
        serversTransport: qube-proxy
        servers:
          - address: "10.77.0.2:443"
  serversTransports:
    qube-proxy:
      proxyProtocol:
        version: 2
http:
  routers:
    qube-http:
      entryPoints: [web]
      rule: Host(`qube.example.org`) || HostRegexp(`^.+\.qube\.example\.org$`)
      service: qube-http
  services:
    qube-http:
      loadBalancer:
        servers:
          - url: "http://10.77.0.2:80"
```

Andere Webserver (nginx `stream` mit `ssl_preread`, Caddy mit layer4, HAProxy `mode tcp` mit `req.ssl_sni`)
gehen genauso: nach SNI an `10.77.0.2:443` durchreichen, PROXY-Protokoll v2 senden.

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
