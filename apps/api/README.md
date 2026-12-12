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

| Endpoint        | Purpose                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /games`    | Supported games with their option schema, ports and capabilities                                       |
| `POST /servers` | Create a server: `{ game, name, subdomain?, options?, startOnDeploy? }`                                |
| `/container/*`  | List, get, start, stop, restart, delete, logs, exec, files, backup, `POST /:id/command` (game console) |
| `GET /health`   | Liveness                                                                                               |

Games are declared in code, see [GAMES.md](./GAMES.md) to add one.
