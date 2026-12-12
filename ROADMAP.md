---
title: qube
desc: Game-Server per Docker verwalten (Minecraft Java/Bedrock, Scribble-rs) – Bun/Elysia-API + Next.js
links:
  Fork: https://github.com/LetsDrinkSomeTea-Agent/qube
  Original: https://github.com/zaroc-dev/qube
  Bestandsaufnahme: C24
  Vorschau: preview:qube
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

- [ ] PR an zaroc-dev/qube (Review durch User)

## Phase 2 — One-Click-Deployment (Vision)
- [ ] Spiele als deklarative Definition im Code (ein Ort pro Spiel), generische API + Formular aus der Definition
- [ ] Neue Spiele: Valheim, Terraria, Factorio
- [ ] Eigene Domain je Server `<server>.qube.<domain>` (Wildcard-DNS) + Port, Web-Spiele per Traefik mit HTTPS
- [ ] Traefik im Compose mit Let's Encrypt (DNS-01, Wildcard-Zertifikat), Web-UI unter `qube.<domain>`
- [ ] Test lokal im LXC unter `*.qube-test.letsdrinksometea.de` (LAN) – DNS-Einträge am Ende wieder entfernen

## Phase 3 — UI/UX (Englisch)
- [ ] Dashboard statt Werbeseite (laufende Server, RAM, Schnellaktionen)
- [ ] Verbindungsadresse mit Kopier-Knopf, beschriftete Aktionen, Löschen nur mit Bestätigung
- [ ] Deploy-Formular: Port automatisch, freier RAM sichtbar
- [ ] Live-Konsole (Logs + Befehle), Spielerliste, CPU/RAM je Server, echtes Speicherlimit
- [ ] Einstellungen nachträglich ändern (Container neu, Volume bleibt), geplante Backups + Wiederherstellen

## Später
- [ ] DNS-Automatik: qube legt SRV-Records an (Minecraft ohne Port), Provider-Schnittstelle, Hetzner zuerst
- [ ] Modrinth als Modpack-Quelle (kein API-Key nötig)
- [ ] Auto-Stop bei Inaktivität, Discord-Benachrichtigungen, mehrere Benutzer/Rollen
- [ ] Login: Passwort-Stärke prüfen statt nur Länge
- [ ] Betrieb auf einem Server (VPS zu klein für Minecraft)
