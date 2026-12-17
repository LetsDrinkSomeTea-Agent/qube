import { t } from 'elysia';

/**
 * Contract of the onboarding routes (GET /setup, PUT /setup), shared by API and web.
 * Everything here is derived from the running configuration; only `reachability` and
 * `completedAt` are stored (QUBE_CONFIG_DIR/setup.json).
 */
export namespace SetupModel {
  /** `ok`: nothing to do; `action`: needed for the chosen setup; `optional`: nice to have; `off`: not used. */
  export const checkState = t.Union([
    t.Literal('ok'),
    t.Literal('action'),
    t.Literal('optional'),
    t.Literal('off'),
  ]);
  export type checkState = typeof checkState.static;

  export const check = t.Object({
    state: checkState,
    /** Short English sentence for the UI, e.g. "HTTPS via Traefik for qube.example.org". */
    detail: t.String(),
  });

  /** How players reach game servers: port forwarding at the router or the VPS tunnel. */
  export const reachability = t.Union([t.Literal('router'), t.Literal('tunnel')]);
  export type reachability = typeof reachability.static;

  export const status = t.Object({
    /** Null until the user has chosen. */
    reachability: t.Nullable(reachability),
    /** ISO time the onboarding was finished or skipped, null while it is open. */
    completedAt: t.Nullable(t.String()),
    checks: t.Object({
      /** Docker daemon reachable through the socket. */
      docker: check,
      /** DOMAIN set (base for the web UI and subdomains). */
      domain: check,
      /** HTTPS via Traefik for the web UI and web games (TRAEFIK_ENABLED + DOMAIN). */
      https: check,
      /**
       * DOMAIN resolves (A record) to where web traffic arrives: with tunnel (web != off) the VPS
       * address, with router the detail just names the address (qube cannot know the home IP),
       * state optional. action when it does not resolve or points elsewhere in tunnel mode.
       */
      domainDns: check,
      /** QUBE_DNS_PROVIDER complete: automatic A record for the tunnel and SRV records. */
      dns: check,
      /** CF_API_KEY set: modpack search in the deploy form. */
      curseforge: check,
      /** Tunnel connected (action when reachability = tunnel and not connected; off for router). */
      tunnel: check,
      /** Host ports limited by QUBE_PORT_RANGE or the tunnel (optional for router: makes forwarding one range). */
      portRange: check,
      /** At least one server exists. */
      firstServer: check,
    }),
    /** Address host players use (`<host>:<port>`), see getConnectionHost. */
    gameHost: t.String(),
    /** Port range new servers get, null without limit. */
    portRange: t.Nullable(t.Object({ from: t.Integer(), to: t.Integer() })),
    memoryTotalMb: t.Integer(),
    cpus: t.Integer(),
    servers: t.Integer(),
  });
  export type status = typeof status.static;

  export const updateBody = t.Object({
    reachability: t.Optional(reachability),
    /** true: mark the onboarding finished; false: open it again. */
    completed: t.Optional(t.Boolean()),
  });
  export type updateBody = typeof updateBody.static;
}
