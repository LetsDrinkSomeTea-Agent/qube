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

## Phase 2 — Ideen
- [ ] Betrieb auf einem Server (Ziel klären: VPS zu klein für Minecraft)
- [ ] Weitere Spiele
