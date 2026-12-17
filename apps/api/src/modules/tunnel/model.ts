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
  });
  export type saveBody = typeof saveBody.static;
}
