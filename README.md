# QUBE (Quick Unified Block Engine)

Game-Server per Docker mit einem Klick bereitstellen – über eine Weboberfläche oder die REST-API.
Spiele-Server sind unter `<DOMAIN>:<port>` erreichbar (Port wird automatisch gewählt),
Web-Spiele laufen über Traefik mit HTTPS unter einer eigenen Subdomain `https://<name>.<DOMAIN>`.

Unterstützt: **Minecraft Java** (Vanilla, CurseForge-Modpacks), **Minecraft Bedrock**, **Valheim**, **Terraria**,
**Factorio**, **Scribble-rs**. Neue Spiele sind eine Datei im Code – siehe [apps/api/GAMES.md](apps/api/GAMES.md).
Funktionen: Server anlegen, starten/stoppen/neu starten, Logs, Konsole (RCON, wo das Spiel es kann), Dateien hochladen,
Backup herunterladen (tar), Löschen inkl. Daten, Speicherlimit je Server.

## Aufbau

| Teil | Pfad | Technik |
|---|---|---|
| API | `apps/api` | Bun, Elysia, dockerode – spricht über `/var/run/docker.sock` mit Docker |
| Web | `apps/web` | Next.js 16, shadcn/ui – ruft die API nur serverseitig auf |
| Traefik | `docker-compose.yml` | HTTPS (Let's Encrypt, DNS-01, Wildcard) für Web-UI und Web-Spiele |

Jeder Server ist ein Container mit Labels `qube.server*`; seine Daten liegen in einem Docker-Volume
`qube-data-<id>` (oder unter `QUBE_DATA_DIR`). Alle Server hängen am Netzwerk `qube-server-network`.
Spiele, die keine Web-Spiele sind, erreicht man direkt über `<DOMAIN>:<port>` – die Ports müssen in der
Firewall des Hosts offen sein.

## Start

1. DNS: A-Records `DOMAIN` und `*.DOMAIN` auf den Host (z. B. `qube.example.org` und `*.qube.example.org`).
2. `cp .env.example .env` und ausfüllen (Domain, Token, Passwort, Session-Secret, ACME/DNS-Provider).
3. `docker compose up -d --build`

Weboberfläche: `https://<DOMAIN>` (Login mit `QUBE_ADMIN_USER` / `QUBE_ADMIN_PASSWORD`), lokal auch http://localhost:3000.
API-Doku (OpenAPI): http://localhost:8080/openapi – nur lokal veröffentlicht.

> **Sicherheit:** Die API steuert Docker und hat damit Root-Rechte auf dem Host. Sie verlangt einen Bearer-Token
> (`QUBE_API_TOKEN`) und sollte nicht öffentlich erreichbar sein. Die Weboberfläche nur über HTTPS betreiben.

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
| `NETWORK_NAME` | API | Netzwerk der Server (Standard `qube-server-network`) |
| `PORT` | API | Port der API (Standard 8080) |

**CurseForge-Key:** Für Modpack-*Installationen* bringt das Image `itzg/minecraft-server` einen eigenen Key mit.
Für die *Suche* in der Oberfläche braucht qube einen eigenen: als Nicht-Spieleentwickler über das Formular auf
https://docs.curseforge.com/rest-api/ („Not a game developer? … apply for a key“) beantragen.

## Entwicklung

```sh
bun install
bun run dev                    # Web :3000 + API :8080 (API braucht Zugriff auf den Docker-Socket)
bun test --cwd apps/api        # Tests API
bun test --cwd apps/web        # Tests Web
bunx tsc --noEmit -p apps/api && bunx tsc --noEmit -p apps/web
```

Alternativ mit Live-Sync: `docker compose -f docker-compose-dev.yml watch`.
