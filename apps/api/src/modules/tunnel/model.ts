import { t } from 'elysia';

/**
 * Contract of the tunnel routes (GET/PUT/DELETE /tunnel), shared by API and web.
 * The private key of the connection code never leaves the API.
 */
export namespace TunnelModel {
  export const state = t.Union([
    /** No connection code saved. */
    t.Literal('off'),
    /** Container is starting or has not tried a handshake yet (< 30 s since start). */
    t.Literal('starting'),
    /** Last WireGuard handshake younger than 180 s. */
    t.Literal('connected'),
    /** Running, but no (recent) handshake: VPS down, firewall (UDP port of the endpoint) closed, wrong code. */
    t.Literal('no-handshake'),
    /** Container missing/crashed or Docker error; see `error`. */
    t.Literal('error'),
  ]);
  export type state = typeof state.static;

  export const portRange = t.Object({ from: t.Integer(), to: t.Integer() });

  export const serverOutside = t.Object({
    id: t.String(),
    name: t.String(),
    /** `ports`: a published port lies outside the range; `network`: not in the tunnel network. */
    reasons: t.Array(t.Union([t.Literal('ports'), t.Literal('network')])),
  });

  export const status = t.Object({
    configured: t.Boolean(),
    state,
    /** ISO time of the last handshake, null if none. */
    lastHandshakeAt: t.Nullable(t.String()),
    /** `<vps>:<udp port>` from the code. */
    endpoint: t.Nullable(t.String()),
    /** Ports the VPS forwards (TCP+UDP); new servers only get ports from here. */
    portRange: t.Nullable(portRange),
    /** Host shown to players in addresses (game host from the form, else the VPS host). */
    gameHost: t.Nullable(t.String()),
    /** A record `gameHost` -> VPS that qube created via DNS automation, null if none. */
    dnsRecord: t.Nullable(t.String()),
    /** Whether DNS automation (QUBE_DNS_PROVIDER) is available to create the A record. */
    dnsAvailable: t.Boolean(),
    /**
     * How web traffic (web UI, web games, ports 80/443) reaches qube: `dnat` VPS forwards 80/443,
     * `proxy` a reverse proxy on the VPS passes qube's host names through, `off` only game ports.
     * Null when not configured.
     */
    web: t.Nullable(t.Union([t.Literal('dnat'), t.Literal('proxy'), t.Literal('off')])),
    /**
     * A records DOMAIN and *.DOMAIN -> VPS that qube manages (set on connect when `pointDomain`,
     * restored to their previous values on disconnect). Empty when qube does not manage them.
     */
    domainRecords: t.Array(t.String()),
    /** IPv4 the VPS host of the endpoint resolves to (target for DOMAIN/*.DOMAIN), null if unknown. */
    vpsAddress: t.Nullable(t.String()),
    /** Docker subnet of tunnelled servers. */
    subnet: t.String(),
    /** Command to run as root on the VPS (shown before a code exists). */
    vpsSetupCommand: t.String(),
    /** Last error or the last lines of the tunnel container log when something is wrong. */
    error: t.Nullable(t.String()),
    /** Existing servers players cannot reach through the tunnel. */
    serversOutside: t.Array(serverOutside),
  });
  export type status = typeof status.static;

  export const saveBody = t.Object({
    /** Connection code printed by the VPS setup script (`qt1_...`). */
    code: t.String({ minLength: 1 }),
    /**
     * Host name players type in (A record -> VPS). Empty/omitted: `play.<DOMAIN>` with an A record
     * created by qube when DNS automation is available, otherwise the VPS host from the code.
     */
    gameHost: t.Optional(t.Nullable(t.String())),
    /**
     * Point DOMAIN and *.DOMAIN at the VPS via DNS automation (only with web != off and DNS
     * automation available; ignored otherwise). Previous records are kept and restored on disconnect.
     */
    pointDomain: t.Optional(t.Boolean()),
  });
  export type saveBody = typeof saveBody.static;
}
