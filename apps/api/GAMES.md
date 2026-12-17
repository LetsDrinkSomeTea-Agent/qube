# Adding a game

A game is **one file** in `src/games/` plus **one entry** in `src/games/index.ts`. The generic
endpoints (`GET /games`, `POST /servers`, `POST /container/:id/command`, `GET /container/:id/players`), port allocation, the
subdomain, the connection address, Traefik labels and the memory limit are all derived from that
definition. Do not touch `ContainerService`, `PortUtils` or the Traefik helpers for a new game.

## Steps

1. Read the image's documentation (Docker Hub / GitHub): ports, volume path, environment variables
   or arguments, how the first world is created, and whether it needs RAM or a license.
2. Create `src/games/<id>.ts` with `defineGame({ ... })` (example below). The `id` is stored in the
   container label `qube.server.game` and must never change afterwards.
3. Add it to `GAMES` in `src/games/index.ts`.
4. Run `bun test --cwd apps/api` and `bunx tsc --noEmit -p apps/api`. `games.test.ts` checks every
   registered game automatically (unique id, titles and descriptions, defaults satisfy the schema,
   a primary port or an HTTP port).
5. Try it for real: start the API, `POST /servers`, check the logs and the address in the response,
   then delete the server with `?force=true&removeData=true`.

## Minimal example

```ts
import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const example = defineGame({
  id: 'example',
  name: 'Example Game',
  description: 'One sentence for the deploy form.',
  category: 'Sandbox',
  image: 'example/server:latest',
  options: t.Object({
    maxPlayers: t.Integer({
      title: 'Max. players',
      description: 'Maximum number of players online at the same time.',
      default: 8,
      minimum: 1,
      maximum: 64,
    }),
  }),
  ports: [{ name: 'game', container: 7777, protocol: 'udp', primary: true }],
  dataPath: '/data',
  memory: () => ({ limitMb: 1024 }),
  env: (options, ctx) => ({ SERVER_NAME: ctx.name, MAX_PLAYERS: String(options.maxPlayers) }),
});
```

## Options

- `options` is a TypeBox object. The web builds the deploy form from its JSON schema, so give
  **every field** a `title`, a `description` and a `default` (required fields without a sensible
  default, like a password, are the only exception).
- Use `Type` from `@sinclair/typebox` (as `t`), **not** Elysia's `t`: Elysia's `t.Integer` and
  `t.Boolean` also accept strings, which makes the JSON schema ugly for the form.
- Choices are unions of literals (`t.Union([t.Literal('a'), t.Literal('b')])`); limits use
  `minimum`/`maximum`/`minLength`/`pattern`.
- The server fills defaults, converts form strings (`"5"` -> `5`), rejects unknown options and
  answers `400` with `field: reason` per invalid field. `env()` and `cmd()` therefore receive
  typed, complete options.
- Rules across fields go into `validate(options, { name })` and return a message (or `null`).

## Ports, web games, data

- `ports`: one entry per port or consecutive range (`count`, e.g. Valheim 2456-2457). Host ports are
  chosen automatically; the container port is the preferred host port, otherwise the next free
  contiguous range. `env()` can read the chosen host port via `requireHostPort(ctx.hostPorts, name)`
  (from `./ports`; the first port of a range).
- `sameAsHost: true`: the container listens on the host port it gets (`container` is then only the
  preferred port). Use it for every game that announces its own port to clients (server browser,
  Steam query), otherwise players see the container port and cannot connect. The image has to
  listen on that port: pass it in `env()` (Valheim `SERVER_PORT`, Factorio `PORT`, Satisfactory
  `SERVERGAMEPORT`). Ranges stay contiguous. Qube remembers the chosen ports in the label
  `qube.server.ports`; servers created before it keep their old container ports until they are
  re-created via the settings (the data stays).
- `alsoProtocol: 'tcp'`: the same port number is published for a second protocol (e.g. Satisfactory
  7777 UDP+TCP); the allocation needs it free for both.
- Host ports come from `QUBE_PORT_RANGE` when it is set (the tunnel forwards only those); the
  container port is then preferred only if it lies inside the range.
- Exactly one port should be `primary: true`; it is shown in `address` as `<host>:<port>` (host =
  `QUBE_GAME_HOST`, else `DOMAIN`, else `QUBE_PUBLIC_HOST`). **Games with ports get no subdomain**
  (no `slug`/`domain` label, `domain` is `null`, `subdomain` in `POST /servers` is a `400`) unless
  they declare `srv`.
- `srv: { service, port }`: the game resolves SRV records (Minecraft Java: `{ service: 'minecraft',
  port: 'game' }`). With `QUBE_DNS_PROVIDER` the server gets a subdomain and the record
  `_<service>._<protocol>.<slug>.<DOMAIN>` -> `QUBE_GAME_HOST:<host port of port>`; the address is
  then just `<slug>.<DOMAIN>`. Only for games whose clients really look the record up.
- `internal: true` (e.g. RCON) is not published on the host.
- Web games set `http: { port }` instead of a primary port. Only they get a subdomain (`slug`,
  unique among web games; `subdomain` in `POST /servers` is optional for them). With
  `TRAEFIK_ENABLED=true` and `DOMAIN` they are routed at `https://<slug>.<DOMAIN>` (wildcard
  certificate with `TRAEFIK_CERTRESOLVER`); without Traefik they automatically get a host port and
  the address `http://<host>:<port>`.
- `dataPath` mounts a volume (`qube-data-<id>`, or a folder below `QUBE_DATA_DIR`) at that path.
  Put everything that must survive restarts there (worlds, saves, configs). Backups copy this
  folder as a whole, so a subfolder (Satisfactory: `/config/saved`) keeps huge game downloads out of
  them; they are fetched again when the container is re-created.
- `memory(options)` sets the hard container limit (`limitMb`). For Java include the overhead on top
  of the heap. `stopTimeoutS` gives slow savers time to write the world on stop.

## Console

`console: { command: (input) => ['rcon-cli', ...input.split(' ')] }` returns the argv that is run
with `docker exec`. Only declare it if the image ships a client that works without extra setup
(RCON client, `send-command`, ...). Without it `hasConsole` is false and
`POST /container/:id/command` answers `400`.

## Player list

`players: { command: ['rcon-cli', 'list'], parse }` makes `GET /container/:id/players` work
(`hasPlayers: true` in `GET /games` and the container info). `command` is exec'd like the console;
`parse(output)` returns `{ online: string[], max?: number }` (`max` only if the output has it).
Check the output format against a real server and test `parse` with samples (see `games.test.ts`).
A non-zero exit code of the command (server still starting) becomes `409`. Without `players` the
endpoint answers `400`.

## Backups

Qube copies the data folder (`dataPath`) of every server, see the README. A game with a console can
make a running server write its world consistently first:
`backup: { before: ['save-off', 'save-all flush'], after: ['save-on'] }` (console inputs, run like
`POST /container/:id/command`, only while the server runs; needs `console`). Without `backup` the
folder is copied as it is.

## Changing settings

The effective options are stored in the label `qube.server.options` and the form to change them is
built from the same schema. Mark every password option with `secret: true` (`t.String({ ..., secret: true })`):
it is left out of the label, shown empty in the form, and an empty value keeps the current one. For that
`env()` / `cmd()` must put the password into a value as a whole or inside a longer string, so it can be
read back; `games.test.ts` checks that every option whose name contains `pass` is marked.

## Secrets

- User-entered secrets (passwords) are normal options. They end up in the container environment,
  which is **not** shown by the API as long as the variable name ends in `_PASS`, `_PASSWORD`,
  `_KEY`, `_TOKEN` or `_SECRET` (see `utils/environment`). If the image takes secrets only as an
  argument (`cmd()`), they are not part of the environment at all.
- Secrets of the operator (API keys such as `CF_API_KEY`) come from the API process: return their
  names from `requiresSecrets(options)`; the value is copied into the container, and the request
  fails with `500` if the API does not have it.
