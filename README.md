# QUBE (Quick Unified Block Engine)

Game-Server per Docker starten und verwalten – über eine Weboberfläche oder die REST-API.

Unterstützt: **Minecraft Java** (Vanilla, CurseForge-Modpacks), **Minecraft Bedrock**, **Scribble-rs**.
Funktionen: Server anlegen, starten/stoppen/neu starten, Logs, Minecraft-Befehle (RCON), Dateien hochladen,
Backup herunterladen (tar), Löschen inkl. Daten.

## Aufbau

| Teil | Pfad | Technik |
|---|---|---|
| API | `apps/api` | Bun, Elysia, dockerode – spricht über `/var/run/docker.sock` mit Docker |
| Web | `apps/web` | Next.js 16, shadcn/ui – ruft die API nur serverseitig auf |
| Traefik | `docker-compose.yml` | optional, Subdomains für Web-Spiele (`<spiel>-<id>.<DOMAIN>`) |

Jeder Server ist ein Container mit Labels `qube.server*`; seine Daten liegen in einem Docker-Volume
`qube-data-<id>` (oder unter `QUBE_DATA_DIR`). Alle Server hängen am Netzwerk `qube-server-network`.

## Start

```sh
cp .env.example .env        # Werte setzen (Token, Passwort, Session-Secret)
docker network create qube-server-network   # einmalig, für Traefik
docker compose up -d --build
```

Weboberfläche: http://localhost:3000 (Login mit `QUBE_ADMIN_USER` / `QUBE_ADMIN_PASSWORD`).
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
| `TRAEFIK_ENABLED`, `TRAEFIK_ENTRYPOINT`, `TRAEFIK_CERTRESOLVER`, `DOMAIN` | API | Traefik-Routing für Web-Spiele |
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
