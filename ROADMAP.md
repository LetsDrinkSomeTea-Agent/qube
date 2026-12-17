---
title: qube
desc: Game-Server per Docker verwalten (Minecraft Java/Bedrock, Scribble-rs) – Bun/Elysia-API + Next.js
links:
  Fork: https://github.com/LetsDrinkSomeTea-Agent/qube
  Original: https://github.com/zaroc-dev/qube
---

## Phase 1 — Lauffähig und sicher
- [x] Fork, lokal per Docker gebaut, Bestandsaufnahme C24
- [x] Docker-Builds repariert (hoisted linker, Typfehler)
- [x] API-Fehler: Absturz beim Löschen, Port-Suche, Log-/Exec-Ausgabe, RCON, Traefik-Port, Env-Anzeige
- [x] Login (Einzel-Admin) + API-Token
- [x] Serverdaten als Docker-Volume, Löschen mit Daten, Backup-Download
- [x] Web: CurseForge ohne Key, Landing-Links, Hydration-Fehler
- [x] README, .env.example, CI, Tests
- [~] CurseForge-API-Key: temporärer Key vom User aktiv (lokal), eigener Key über das Formular (README)

- [x] PR an zaroc-dev/qube gemergt (#5)

## Phase 2 — One-Click-Deployment (Vision)
- [x] Spiele als deklarative Definition im Code (ein Ort pro Spiel), generische API + Formular aus der Definition
- [x] Neue Spiele: Valheim, Terraria, Factorio
- [x] Satisfactory
- [x] Pixel Party (Web-Spiel)
- [x] Yaygara (Web-Spiel)
- [x] Depicture (Web-Spiel)
- [x] TOSIOS (Web-Spiel)
- [x] Eigene Domain je Server `<server>.qube.<domain>` (Wildcard-DNS) + Port, Web-Spiele per Traefik mit HTTPS
- [x] Traefik im Compose mit Let's Encrypt (DNS-01, Wildcard-Zertifikat), Web-UI unter `qube.<domain>`
- [x] Test lokal im LXC unter `*.qube-test.letsdrinksometea.de` (LAN)
- [x] Aufräumen am Ende: DNS `qube-test`/`*.qube-test`, Werkbank-Durchleitung `traefik/dynamic/qube-test.yml` (siehe ~/SETUP.md)
- [x] Valheim/Factorio: Host-Port = Container-Port, sonst falscher Port im Serverbrowser

## Phase 3 — UI/UX (Englisch)
- [x] Deploy mit Fortschrittsanzeige (Download, Schritte); Subdomain nur für Web-Spiele, sonst DOMAIN:Port
- [x] Oberfläche auf Englisch, Verbindungsadresse mit Kopier-Knopf, Konsole mit Ausgabe
- [x] Dashboard statt Werbeseite (laufende Server, RAM, Schnellaktionen)
- [x] Beschriftete Aktionen, Löschen in der Liste nur mit Bestätigung
- [x] Deploy-Formular: freier RAM des Hosts sichtbar (Port ist schon automatisch)
- [x] Live-Konsole (Logs + Befehle zusammen), Spielerliste, CPU/RAM je Server (Speicherlimit gibt es schon)
- [x] Einstellungen nachträglich ändern (Container neu, Volume bleibt), geplante Backups + Wiederherstellen (inkl. Upload, Sicherheits-Backup)

## Phase 4 — Mobil + Automatik pro Server
- [x] Pro Server: Backup-Zeitplan + Anzahl (Standard aus QUBE_BACKUP_*), Auto-Stop nach X Minuten ohne Spieler (Spiele mit Spielerliste: Minecraft Java, Factorio)
- [x] Mobil: Navigation unten, Serverliste als Karten, Detailseite kompakt (Hauptaktion + Menü, Details einklappbar), Spieleauswahl als Raster
- [x] Automatik-Einstellungen in der UI (ohne Neuerstellen des Containers)

## Phase 5 — Ohne Portfreigabe (Companion auf VPS)
- [x] Entscheidung: echte Spieler-IP per DNAT + Policy-Routing (kein HAProxy: kein UDP, PROXY-Protokoll kann kaum ein Spiel)
- [x] VPS statisch statt Agent: ganze Spanne 25000-25099 (TCP+UDP) → qube, WireGuard UDP 25100 (apps/tunnel/vps/setup.sh)
- [x] API: QUBE_PORT_RANGE, Tunnel-Netz qube-tunnel (Web-Spiele hinter Traefik bleiben), QUBE_GAME_HOST als Adresse
- [x] Dienst `tunnel` (Compose-Profil): WireGuard + Routing-Regeln, räumt beim Stoppen ab
- [x] VPS eingerichtet (wg-quick@wg-qube)
- [x] Provider-Firewall: 25000-25100 TCP+UDP freigegeben (User)
- [x] Ende-zu-Ende-Test (2026-12-17): Minecraft über VPS-Port, echte Spieler-IP im Log, UDP mit echter IP, Ausgang = VPS-IP
- [x] SRV-Records (Minecraft Java ohne Port) auf QUBE_GAME_HOST, Hetzner; angelegt beim Deploy, bleibt bei Einstellungen, weg beim Löschen
- [x] PR zaroc-dev/qube#6 offen (Review User)
- [x] Einrichtung über die Weboberfläche: Verbindungscode vom VPS-Skript, Sidecar per API, Seite Tunnel (PR #7, baut auf #6 auf)
- [x] Setup guide /setup: Schritt für Schritt (System, Erreichbarkeit, Domain & HTTPS, DNS, Extras, erster Server) (PR #8)
- [x] Weboberfläche + Web-Spiele durch den Tunnel (80/443 per DNAT oder SNI-Passthrough mit PROXY-Protokoll), DOMAIN/*.DOMAIN per DNS-Automatik auf den VPS mit dauerhafter Sicherung (PR #8)
- [x] Live getestet über den VPS des Users (Modus proxy): HTTPS mit gültigem Zertifikat, echte Client-IP, DNS beim Trennen zurückgesetzt; Testumgebung abgeräumt
- [ ] Merge #6 → #7 → #8 (Review User)

## Später
- [ ] DNS: weitere Provider (Cloudflare …); Subdomain für SRV-Spiele im Deploy-Formular wählbar (bisher aus dem Namen)
- [ ] Modrinth als Modpack-Quelle (kein API-Key nötig)
- [ ] Discord-Benachrichtigungen, mehrere Benutzer/Rollen
- [ ] Login: Passwort-Stärke prüfen statt nur Länge
- [ ] Betrieb auf einem Server (VPS zu klein für Minecraft)
