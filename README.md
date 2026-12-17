# QUBE (Quick Unified Block Engine)

Game-Server per Docker mit einem Klick bereitstellen – über eine Weboberfläche oder die REST-API.
Spiele-Server sind unter `<DOMAIN>:<port>` erreichbar (Port wird automatisch gewählt),
Web-Spiele laufen über Traefik mit HTTPS unter einer eigenen Subdomain `https://<name>.<DOMAIN>`.
Optional ohne Portfreigabe zu Hause: ein VPS reicht die Spielports per WireGuard durch, die echte Spieler-IP
bleibt erhalten ([Tunnel-Companion](apps/tunnel/README.md)); Minecraft Java dann per SRV-Record ohne Port.

Unterstützt: **Minecraft Java** (Vanilla, CurseForge-Modpacks), **Minecraft Bedrock**, **Valheim**, **Terraria**,
**Factorio**, **Satisfactory** (braucht 8–16 GB RAM), **Scribble-rs**, **Pixel Party**, **Yaygara**, **Depicture**, **TOSIOS** (Browser-Partyspiele als Web-Spiele). Neue Spiele sind eine Datei im Code – siehe [apps/api/GAMES.md](apps/api/GAMES.md).
Funktionen: Server anlegen, Einstellungen nachträglich ändern, starten/stoppen/neu starten, Logs, Konsole (RCON, wo das Spiel es kann),
Dateien hochladen, Backups (zeitgesteuert, aufbewahrt, wiederherstellbar; auch als tar herunterladen), Löschen inkl. Daten,
Speicherlimit je Server.

## Überblick

```mermaid
flowchart TB
  q((qube))
  q --- s["<b>Spiele als Code</b><br/>Minecraft Java + Bedrock<br/>Valheim · Terraria · Factorio<br/>Satisfactory · Web-Spiele<br/>neues Spiel = eine Datei"]
  q --- m["<b>Server verwalten</b><br/>Deploy mit Fortschritt<br/>Start · Stop · Neustart<br/>Live-Konsole + Spielerliste<br/>Einstellungen ändern<br/>CPU/RAM, Speicherlimit"]
  q --- d["<b>Daten + Automatik</b><br/>Volume je Server<br/>Backups mit Zeitplan<br/>Wiederherstellen, Upload, tar<br/>Auto-Stop ohne Spieler"]
  q --- r["<b>Erreichbarkeit</b><br/>Traefik + HTTPS<br/>Tunnel über VPS<br/>echte Spieler-IP<br/>SRV- und A-Records"]
  q --- b["<b>Bedienung</b><br/>Weboberfläche, mobil<br/>Setup guide<br/>REST-API + OpenAPI"]
```

## Aufbau

```mermaid
flowchart TB
  admin([Admin · Browser])
  player([Spieler · Game-Client / Browser])

  subgraph vps["VPS · optional, ersetzt die Portfreigabe am Router"]
    wg["WireGuard + nftables<br/>leitet Spielports und 80/443 weiter<br/>echte Spieler-IP bleibt"]
  end

  subgraph host["qube-Host · Docker"]
    direction TB
    tunnel["qube-tunnel<br/>WireGuard, Routing"]
    traefik["Traefik<br/>HTTPS, Let's Encrypt"]
    web["Web · Next.js"]
    api["API · Bun + Elysia"]
    subgraph servers["Game-Server · je Container + Volume"]
      game["Minecraft, Valheim, Factorio, …"]
      webgame["Web-Spiele · Pixel Party, …"]
    end
    store[("Backups + Einstellungen")]
  end

  dns[("DNS-Provider · SRV/A-Records")]

  admin -->|HTTPS| traefik
  player -->|"Spielports · 80/443"| wg
  wg <-->|"UDP 25100"| tunnel
  tunnel --> game
  tunnel --> traefik
  traefik --> web
  traefik --> webgame
  web -->|"Bearer-Token"| api
  api -->|"Docker-Socket"| servers
  api --> store
  api -.-> dns
  api -.->|startet| tunnel
```

| Teil | Pfad | Technik |
|---|---|---|
| API | `apps/api` | Bun, Elysia, dockerode – spricht über `/var/run/docker.sock` mit Docker |
| Web | `apps/web` | Next.js 16, shadcn/ui – ruft die API nur serverseitig auf |
| Traefik | `docker-compose.yml` | HTTPS (Let's Encrypt, DNS-01, Wildcard) für Web-UI und Web-Spiele |
| Tunnel (optional) | `apps/tunnel` | WireGuard zum VPS + Policy-Routing; Container `qube-tunnel`, den die API startet; VPS-Seite `apps/tunnel/vps/setup.sh` |

Jeder Server ist ein Container mit Labels `qube.server*`; seine Daten liegen in einem Docker-Volume
`qube-data-<id>` (oder unter `QUBE_DATA_DIR`). Alle Server hängen am Netzwerk `qube-server-network`,
mit Tunnel alle außer Web-Spielen am Netz `qube-tunnel`.
Spiele, die keine Web-Spiele sind, erreicht man direkt über `<DOMAIN>:<port>` – die Ports müssen dann in der
Firewall/am Router des Hosts offen sein. Mit Tunnel stattdessen über `<QUBE_GAME_HOST>:<port>` (VPS).

## Start

1. DNS: A-Records `DOMAIN` und `*.DOMAIN` auf den Host (z. B. `qube.example.org` und `*.qube.example.org`).
2. `cp .env.example .env` und ausfüllen (Domain, Token, Passwort, Session-Secret, ACME/DNS-Provider).
3. `docker compose up -d --build`
4. In der Weboberfläche führt der **Setup guide** (`/setup`, Karte auf dem Dashboard) Schritt für Schritt weiter:
   Systemprüfung, Erreichbarkeit (Portfreigabe am Router oder [Tunnel über einen VPS](apps/tunnel/README.md)),
   Adressen/DNS, Extras (CurseForge), erster Server. Was nur in der `.env` geht, zeigt er mit fertigen Zeilen an.

Weboberfläche: `https://<DOMAIN>` (Login mit `QUBE_ADMIN_USER` / `QUBE_ADMIN_PASSWORD`), lokal auch http://localhost:3000.
API-Doku (OpenAPI): http://localhost:8080/openapi – nur lokal veröffentlicht.

> **Sicherheit:** Die API steuert Docker und hat damit Root-Rechte auf dem Host. Sie verlangt einen Bearer-Token
> (`QUBE_API_TOKEN`) und sollte nicht öffentlich erreichbar sein. Die Weboberfläche nur über HTTPS betreiben.

## Erreichbarkeit

Spieler erreichen die Server entweder über eine Portfreigabe am Router oder – ohne Portfreigabe – über einen
kleinen VPS als [Tunnel-Companion](apps/tunnel/README.md). Die Wahl trifft man im Setup guide.

```mermaid
flowchart TB
  p([Spieler])
  p --> q{Erreichbarkeit<br/>im Setup guide}
  q -->|Portfreigabe am Router| r["Router leitet Spielports<br/>und 80/443 weiter"]
  q -->|Tunnel über VPS| v["VPS: 25000-25099 TCP+UDP<br/>und 80/443 per DNAT<br/>oder SNI-Passthrough"]
  r --> h["qube-Host"]
  v -->|"WireGuard, Absender-IP bleibt"| t["qube-tunnel<br/>Policy-Routing + Connmark"]
  t --> h
  h --> g["Game-Server<br/>Netz qube-tunnel"]
  h --> w["Traefik<br/>Weboberfläche + Web-Spiele"]
  g -.->|"Antworten + Ausgang<br/>(Steam-Liste) über VPS"| v
```

## Konfiguration

| Variable | Wo | Bedeutung |
|---|---|---|
| `QUBE_API_TOKEN` | API + Web | gemeinsamer Token, Pflicht in Production (`openssl rand -hex 32`) |
| `QUBE_ADMIN_USER` / `QUBE_ADMIN_PASSWORD` | Web | Login (Benutzer Standard `admin`, Passwort mind. 12 Zeichen) |
| `QUBE_SESSION_SECRET` | Web | signiert das Session-Cookie, ≥ 32 Zeichen |
| `QUBE_TRUST_PROXY` | Web | `true` nur hinter eigenem Reverse Proxy (wertet dann `X-Forwarded-*` aus) |
| `QUBE_API_URL` | Web | Adresse der API (Compose: `http://api:8080`) |
| `NEXT_BASE_PATH` | Web (Build-Arg) | optional, Betrieb unter Unterpfad, z. B. `/qube` |
| `CF_API_KEY` | API + Web | CurseForge-Key für die Modpack-Suche; in `.env` in einfache Anführungszeichen (enthält `$`) |
| `DOMAIN` | alle | Web-UI unter `DOMAIN`, Spiele unter `DOMAIN:<port>`, Web-Spiele unter `<name>.DOMAIN` |
| `QUBE_PUBLIC_HOST` | API | Host in Adressen, wenn keine `DOMAIN` gesetzt ist (Standard `localhost`) |
| `ACME_EMAIL`, `ACME_DNS_PROVIDER`, `HETZNER_API_TOKEN` | Traefik | Let's Encrypt per DNS-01 ([Provider](https://doc.traefik.io/traefik/https/acme/#providers); Zugangsvariable je Provider) |
| `ACME_CA_SERVER` | Traefik | z. B. Staging-CA zum Testen |
| `TRAEFIK_HTTP_PORT` / `TRAEFIK_HTTPS_PORT` | Traefik | abweichende Host-Ports (Standard 80/443) |
| `TRAEFIK_ENABLED` | API | `false`: Web-Spiele über Host-Port statt Traefik |
| `QUBE_DATA_DIR` | API | optional: Serverdaten als Host-Ordner statt Volume (wird beim Löschen nicht entfernt) |
| `QUBE_BACKUP_SCHEDULE` | API | Cron-Ausdruck (5 Felder, Serverzeit) der automatischen Backups, Standard `0 4 * * *`; `off` schaltet sie ab |
| `QUBE_BACKUP_KEEP` | API | Backups, die je Server aufbewahrt werden (die neuesten, auch manuelle), Standard `7` |
| `QUBE_BACKUP_DIR` | API | Speicherort der Backups; Compose setzt `/backups` (Volume `qube-backups`), ohne Angabe `./data/backups` |
| `QUBE_AUTO_STOP_MINUTES` | API | Standard für „Server nach X Minuten ohne Spieler stoppen“ (5 bis 1440), leer oder `off` = aus (Standard); gilt nur für Spiele mit Spielerliste |
| `QUBE_MAX_UPLOAD_MB` | API | größte Datei beim Wiederherstellen per Upload in MB, Standard `512` (wird im Speicher gehalten) |
| `NETWORK_NAME` | API | Netzwerk der Server (Standard `qube-server-network`) |
| `QUBE_PORT_RANGE` | API | Host-Ports neuer Server nur aus dieser Spanne, z. B. `25000-25099`; mit Tunnel kommt die Spanne aus dem Verbindungscode |
| `QUBE_GAME_HOST` | API | Host in den Adressen der Spiele; Vorrang vor `DOMAIN` (mit Tunnel gilt die Angabe aus der Weboberfläche) |
| `QUBE_CONFIG_DIR` | API | Einstellungen aus der Weboberfläche (Tunnel); Compose: Volume `qube-config` unter `/config` |
| `QUBE_TUNNEL_SUBNET` | API | Docker-Netz der getunnelten Server, Standard `172.31.77.0/24` |
| `QUBE_TUNNEL_SETUP_URL` | API | Adresse des VPS-Skripts im angezeigten Befehl (Standard: dieses Repo, Branch master) |
| `QUBE_TUNNEL_IMAGE` | API | nur falls die API ihr eigenes Image nicht findet: Image für den Container `qube-tunnel` |
| `QUBE_DNS_PROVIDER`, `QUBE_DNS_ZONE` | API | SRV-Records (Minecraft Java ohne Port): `hetzner` + Zone, nutzt `HETZNER_API_TOKEN`; `QUBE_GAME_HOST` muss ein Hostname sein |
| `PORT` | API | Port der API (Standard 8080) |

**CurseForge-Key:** Für Modpack-*Installationen* bringt das Image `itzg/minecraft-server` einen eigenen Key mit.
Für die *Suche* in der Oberfläche braucht qube einen eigenen: als Nicht-Spieleentwickler über das Formular auf
https://docs.curseforge.com/rest-api/ („Not a game developer? … apply for a key“) beantragen.

## Einstellungen ändern

Auf der Detailseite eines Servers öffnet **Settings** das Formular des Spiels, vorbelegt mit den Werten beim Anlegen.
Qube legt den Container dann neu an (alter Container wird gestoppt, ein neuer mit denselben Host-Ports, demselben
Datenvolume und derselben Subdomain erstellt, der alte entfernt). Lief der Server, startet er wieder; schlägt etwas
fehl, kommt der alte Container zurück. Dabei ändert sich die Container-ID, nicht die Daten.
Die Optionen stehen ohne Passwörter im Label `qube.server.options`; ein leer gelassenes Passwortfeld behält den
bisherigen Wert (er wird aus Umgebung/Startargumenten des Containers gelesen). Passwörter lassen sich so ändern,
aber nicht entfernen. Server, die vor dieser Funktion angelegt wurden, haben kein Label und sind nicht änderbar.
API: `GET /container/:id/options`, `PUT /container/:id/options` (`{ name?, options }`, Antwort `202 { jobId }`).

## Backups

- **Speicherort:** Volume `qube-backups` (Label `qube.volume=backups`), an die API unter `/backups` gemountet
  (`QUBE_BACKUP_DIR`). Da die API selbst im Container läuft, ist ein gemountetes Volume die einfachste robuste Lösung:
  die API schreibt normale Dateien, ohne Hilfscontainer. Ablage: `<name>-<server-id>/<YYYYMMDD-HHmm>.tar.gz` (UTC).
  Der Ordner wird über die Server-ID gefunden, bleibt also beim Umbenennen und bei Änderungen der Einstellungen erhalten.
  Für Backups auf dem Host: `QUBE_BACKUP_DIR` auf einen gemounteten Host-Ordner legen.
- **Zeitplan:** `QUBE_BACKUP_SCHEDULE` ist der Standard-Zeitplan; jeder Server kann einen eigenen haben (siehe
  [Automatik pro Server](#automatik-pro-server)). Qube sichert die Server mit Daten (laufend oder gestoppt) nacheinander und
  löscht ältere als `QUBE_BACKUP_KEEP` (je Server einstellbar). Spiele mit Konsole können davor Befehle ausführen (`backup` in der Spiel-Definition; bei Minecraft
  Java `save-off`/`save-all flush` und danach `save-on`), damit die Welt konsistent kopiert wird.
- **Weboberfläche:** Reiter *Backups* der Detailseite: Liste, *Create backup now*, Download, Restore, Löschen, *Restore from file*.
  Wiederherstellen geht nur bei gestopptem Server und ersetzt den Inhalt des Datenordners. Davor legt Qube ein
  Sicherheits-Backup `pre-restore-<Zeit>.tar.gz` an (Badge „Before restore“, nur das neueste bleibt, von `QUBE_BACKUP_KEEP`
  unberührt) und spielt es zurück, falls das Einspielen scheitert. Archive werden vorab geprüft: nur Dateien und Ordner im
  Datenordner; Symlinks nur relativ ohne `..`, Hardlinks nur auf Pfade im Datenordner, nichts unterhalb eines Links, keine Geräte/FIFOs.
- **Sperre:** Einstellungsänderung, Backup (manuell/geplant) und Restore eines Servers schließen sich aus (409; das geplante
  Backup überspringt den Server mit Log).
- **API:** `GET|POST /container/:id/backups`, `GET|DELETE /container/:id/backups/:backupId`,
  `POST /container/:id/restore` (`{ backupId }` oder multipart `file` mit `.tar`/`.tar.gz`). `GET /system` nennt Zeitplan und Aufbewahrung.
  Beim Löschen eines Servers mit Daten (`removeData=true`) werden seine Backups mitgelöscht, sonst bleiben sie.
- Das Volume ist nicht Teil der Server-Datenvolumes: vor dem Löschen/Neuaufsetzen des Hosts bei Bedarf selbst sichern.

## Automatik pro Server

Jeder Server hat eigene Automatik-Einstellungen, die sofort wirken (ohne den Container neu zu erstellen):

- **Backup-Zeitplan:** 5-Feld-Cron-Ausdruck (Serverzeit) oder `null` = keine geplanten Backups für diesen Server.
- **Aufbewahrung:** Anzahl der neuesten Backups (1 bis 100, manuelle zählen mit), die beim Prunen bleiben.
- **Auto-Stop:** Nach `idleMinutes` (5 bis 1440) ohne Spieler wird der Server regulär gestoppt (kein Kill); `null` = aus.
  Nur für Spiele mit Spielerliste. Qube fragt jede Minute die Spieler ab; schlägt die Abfrage fehl (Server startet noch),
  zählt die Minute nicht. Die Leerlaufzeit steht im Speicher und beginnt nach einem Neustart der API von vorn. Ein Server, auf dem
  gerade ein Backup, Restore oder eine Einstellungsänderung läuft, wird in dieser Minute übersprungen.
- **Standard:** Ohne eigene Einstellung gelten `QUBE_BACKUP_SCHEDULE`, `QUBE_BACKUP_KEEP` und `QUBE_AUTO_STOP_MINUTES`.
- **Speicherort:** `<QUBE_BACKUP_DIR>/.automation/<server-id>.json` (bleibt beim Neuerstellen des Containers erhalten; beim Löschen
  mit `removeData=true` wird die Datei mitgelöscht). Eine kaputte Datei wird mit Warnung im Log ignoriert, es gilt der Standard.
- **API:** `GET|PUT|DELETE /container/:id/automation`. `PUT` nimmt
  `{ "backup": { "schedule": "0 4 * * *" | null, "keep": 7 }, "autoStop": { "idleMinutes": 30 | null } }`; ein ungültiger Cron-Ausdruck
  oder Auto-Stop bei einem Spiel ohne Spielerliste ergibt `400`. `DELETE` setzt auf den Standard zurück. Antwort jeweils:
  `{ settings, isDefault, defaults, autoStopSupported, idle: { since, stopsAt } }`.

## Entwicklung

```sh
bun install
bun run dev                    # Web :3000 + API :8080 (API braucht Zugriff auf den Docker-Socket)
bun test --cwd apps/api        # Tests API
bun test --cwd apps/web        # Tests Web
bunx tsc --noEmit -p apps/api && bunx tsc --noEmit -p apps/web
```

Alternativ mit Live-Sync: `docker compose -f docker-compose-dev.yml watch`.
