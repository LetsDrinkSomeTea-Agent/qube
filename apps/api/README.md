# api

To install dependencies:

```bash
bun install
```

To run:

```bash
bun src/index.ts
```

This project was created using `bun init` in bun v1.3.5. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.

## Konfiguration

Siehe Tabelle in der [README im Wurzelverzeichnis](../../README.md#konfiguration).

## Endpoints

All routes except `GET /health` and `/openapi` need `Authorization: Bearer <QUBE_API_TOKEN>`
(also the event streams, so browsers use `fetch`, not `EventSource`).

| Endpoint                                                                                                         | Purpose                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET /games`                                                                                                     | Supported games with their option schema, ports and capabilities (`hasConsole`, `hasPlayers`)                     |
| `POST /servers`                                                                                                  | Deploy: `{ game, name, subdomain?, options?, startOnDeploy? }` -> `202 { jobId }`; `subdomain` only for web games and SRV games |
| `GET /servers/jobs`                                                                                              | Running and recent deployments (kept 10 min after they finish), newest first                                      |
| `GET /servers/jobs/:id`                                                                                          | State of one deployment (`404` if unknown or expired)                                                             |
| `GET /servers/jobs/:id/events`                                                                                   | SSE: `data: <job JSON>` per change (max. 4/s), ends after `done`/`error`                                          |
| `GET /container/list`, `GET /container/:id`, `PUT .../start`, `.../stop`, `.../restart`, `DELETE /container/:id` | Manage servers                                                                                                    |
| `GET /container/:id/stats`                                                                                       | `{ cpuPercent, memoryUsedMb, memoryLimitMb }` of a running server (`409` if stopped)                              |
| `GET /container/stats`                                                                                           | The same for all running servers: `{ [containerId]: stats }`                                                      |
| `GET /container/:id/players`                                                                                     | `{ online: string[], max? }`; `400` without player list, `409` if stopped or not ready yet                        |
| `GET /container/:id/logs`                                                                                        | Last lines as one text; `GET .../logs/stream?tail=200` is SSE: `data: {"stream":"stdout"\|"stderr","line":"..."}` |
| `POST /container/:id/exec`, `.../command`, `.../files`, `GET .../backup`                                         | Exec, game console, upload files, data backup                                                                     |
| `GET /system`                                                                                                    | `{ memoryTotalMb, memoryAvailableMb, cpus, servers: { total, running }, reservedMemoryMb }`                       |
| `GET /health`                                                                                                    | Liveness                                                                                                          |

### Addresses

Web games (`http`) get a subdomain: `https://<slug>.<DOMAIN>` behind Traefik, otherwise
`http://<host>:<port>`. Games with an SRV record (`srv`, Minecraft Java) get `<slug>.<DOMAIN>`
without a port when DNS automation is on (`QUBE_DNS_PROVIDER`) and the record was created. All
other games have no subdomain: `<host>:<port>` with host = `QUBE_GAME_HOST`, else `DOMAIN`, else
`QUBE_PUBLIC_HOST`; `domain` is `null`.

### Deployment jobs

```mermaid
sequenceDiagram
  actor A as Admin
  participant W as Web
  participant P as API
  participant D as Docker
  participant N as DNS (optional)
  A->>W: Spiel wählen, Formular ausfüllen
  W->>P: POST /servers
  P-->>W: 202 jobId
  P->>D: Image ziehen (Fortschritt)
  P->>D: freie Ports suchen (Spanne), Container + Volume anlegen
  P->>N: SRV-Record (Minecraft Java)
  P->>D: Container starten
  W->>P: GET /servers/jobs/:id/events (SSE)
  P-->>W: pulling → creating → starting → done
  W-->>A: Adresse zum Kopieren
```

`POST /servers` checks the request (`400` bad options or subdomain, `404` unknown game, `409` subdomain
taken, `500` missing secret) and answers `202 { jobId }`; the server is then created in the
background. Job state: `{ id, game, name, stage, progress?, message?, containerId?, error?, startedAt,
updatedAt }` with `stage` = `queued` -> `pulling` (only if the image is not local; `progress` =
`{ current, total }` bytes over all layers, `total` grows while layers are discovered) -> `creating`
(port search, container) -> `starting` (only with `startOnDeploy`) -> `done`, or `error` (with
`error`; `containerId` is set once the container exists). Jobs live in memory only.

Games are declared in code, see [GAMES.md](./GAMES.md) to add one.
