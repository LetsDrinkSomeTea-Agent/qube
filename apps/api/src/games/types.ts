import type { Static, TObject } from '@sinclair/typebox';

export type Protocol = 'tcp' | 'udp';

export interface PortSpec {
  /** Stable name; env() reads the host port under this name (`ctx.hostPorts`). */
  name: string;
  /**
   * Container port; the first port of the range when `count` > 1. Also the preferred host port.
   * With `sameAsHost` it is only the preferred port: the container then listens on the host port.
   */
  container: number;
  protocol: Protocol;
  /** The same ports are published for this second protocol, too (e.g. Satisfactory 7777 UDP+TCP). */
  alsoProtocol?: Protocol;
  /**
   * The container listens on the host port it gets, so the port the game announces to its clients
   * (server browser, Steam query) is the one players connect to. The game needs it: `env()` gets
   * the port via `ctx.hostPorts` (see requireHostPort) and has to make the image listen on it.
   */
  sameAsHost?: boolean;
  /** Consecutive ports (e.g. Valheim 2456-2457 = 2); the host range is chosen contiguously. */
  count?: number;
  /** The port shown in the connection address (the first one wins). */
  primary?: boolean;
  /** Not published on the host (e.g. RCON); only exposed inside the server network. Not with `sameAsHost`. */
  internal?: boolean;
}

/** Players currently online; `max` only when the game reports it. */
export interface PlayerList {
  online: string[];
  max?: number;
}

export interface GameContext {
  name: string;
  /** Subdomain label of a web game; null for all other games (they have no subdomain). */
  slug: string | null;
  /** `<slug>.<DOMAIN>` of a web game, null for other games or when DOMAIN is not configured. */
  domain: string | null;
  /** Chosen host port per PortSpec name (first port of a range). */
  hostPorts: Record<string, number>;
}

/** One game = one definition. Register it in games/index.ts, see GAMES.md. */
export interface GameDefinition<S extends TObject = TObject> {
  /** Stored in the label `qube.server.game`; never change it after release. */
  id: string;
  name: string;
  description: string;
  category?: string;
  image: string | ((options: Static<S>) => string);
  /**
   * TypeBox object; the web builds the deploy form from its JSON schema. Give every field
   * `title`, `description` and (unless it is required) a `default`. Build it with TypeBox's
   * `Type`, not Elysia's `t`: `t.Integer`/`t.Boolean` accept strings and blur the JSON schema.
   * Mark passwords with `secret: true`: they are not stored in the container's option label and
   * stay empty in the settings form (an empty value keeps the current one).
   */
  options: S;
  ports: PortSpec[];
  /**
   * Web game: reachable via Traefik at https://<slug>.<DOMAIN>, otherwise via a host port. Only web
   * games get a subdomain; all others are reached at `<DOMAIN>:<port>`.
   */
  http?: { port: number };
  /**
   * The game looks up an SRV record (`_<service>._<protocol>.<host>`), so players can connect by
   * name without a port. With DNS automation (QUBE_DNS_PROVIDER) the server gets a subdomain and
   * a record pointing to QUBE_GAME_HOST and the host port of `port` (a PortSpec name).
   */
  srv?: { service: string; port: string };
  /** Volume mount for persistent data. */
  dataPath?: string;
  /** Hard container memory limit (cgroup), including overhead. */
  memory?(options: Static<S>): { limitMb: number };
  /** Seconds Docker waits after SIGTERM before killing (worlds that need time to save). */
  stopTimeoutS?: number;
  env(options: Static<S>, ctx: GameContext): Record<string, string>;
  cmd?(options: Static<S>): string[];
  /** Maps user input to the argv that is exec'd in the container. */
  console?: { command(input: string): string[] };
  /**
   * Console inputs (see `console`) that make a running server's files consistent for a backup:
   * `before` runs ahead of the copy, `after` runs once it is done. Needs `console`.
   */
  backup?: { before?: string[]; after?: string[] };
  /** Lists the online players: the argv that is exec'd (like `console`) and a parser for its output. */
  players?: { command: string[]; parse(output: string): PlayerList };
  /** Names of API-process env vars that are copied into the container (e.g. API keys). */
  requiresSecrets?(options: Static<S>): string[];
  /** Cross-field rules the schema cannot express; returns an error message or null. */
  validate?(options: Static<S>, ctx: { name: string }): string | null;
}

/** Registry type: the option types of the concrete schemas are erased there (checked at runtime). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGame = GameDefinition<any>;

/** Identity helper that infers the option types of `env`, `cmd`, ... from the schema. */
export function defineGame<S extends TObject>(definition: GameDefinition<S>): GameDefinition<S> {
  return definition;
}
