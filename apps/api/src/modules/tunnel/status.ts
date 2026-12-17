import type { PortRange } from '../../utils/ports/range';
import type { TunnelModel } from './model';
import type { ActiveTunnel } from './store';

/** A handshake younger than this counts as a working tunnel (WireGuard renews it every ~2 minutes). */
const HANDSHAKE_FRESH_S = 180;
/** A new container gets this long to complete its first handshake. */
const STARTING_GRACE_S = 30;
const LOG_LINES = 5;
// Points to the upstream repo's master: the script only exists there once this branch is merged.
const DEFAULT_SETUP_URL =
  'https://raw.githubusercontent.com/zaroc-dev/qube/master/apps/tunnel/vps/setup.sh';

export type ContainerCondition = 'running' | 'stopped' | 'missing';

/** Newest handshake of `wg show <interface> latest-handshakes` (`<public key>\t<unix seconds>`); null if none. */
export function parseLatestHandshake(output: string): Date | null {
  const seconds = output
    .split('\n')
    .map((line) => Number(line.trim().split(/\s+/)[1]))
    .filter((value) => Number.isFinite(value) && value > 0);
  return seconds.length > 0 ? new Date(Math.max(...seconds) * 1000) : null;
}

/** State of a configured tunnel; `startedAt` is when the container (last) started. */
export function tunnelState(params: {
  container: ContainerCondition;
  startedAt: Date | null;
  lastHandshake: Date | null;
  now: Date;
}): Exclude<TunnelModel.state, 'off'> {
  const { container, startedAt, lastHandshake, now } = params;
  if (container !== 'running') return 'error';
  if (lastHandshake && (now.getTime() - lastHandshake.getTime()) / 1000 < HANDSHAKE_FRESH_S) {
    return 'connected';
  }
  const runningFor = startedAt ? (now.getTime() - startedAt.getTime()) / 1000 : Infinity;
  return !lastHandshake && runningFor < STARTING_GRACE_S ? 'starting' : 'no-handshake';
}

/**
 * Web mode of the saved code and the A records qube manages for DOMAIN. The names are relative to
 * the DNS zone like `dnsRecord` (`qube`, `*.qube`; `@` and `*` for the zone apex); empty = none.
 */
export function webFields(
  tunnel: ActiveTunnel | null
): Pick<TunnelModel.status, 'web' | 'domainRecords'> {
  return {
    web: tunnel?.connection.web ?? null,
    domainRecords: tunnel?.previousRecords.map((record) => record.name) ?? [],
  };
}

/** The last lines of a container log, for the error field; null when there is nothing. */
export function lastLogLines(log: string, count = LOG_LINES): string | null {
  const lines = log
    .split('\n')
    .map((line) => line.trimEnd())
    .filter(Boolean);
  return lines.length > 0 ? lines.slice(-count).join('\n') : null;
}

/** What the check for "can players reach this server through the tunnel" needs of a container. */
export interface ServerFacts {
  id: string;
  name: string;
  /** Web game behind Traefik: not reached through the tunnel on purpose. */
  viaTraefik: boolean;
  /** Published host ports (any protocol). */
  hostPorts: number[];
  networks: string[];
}

/** The part of a Docker inspection that ServerFacts is made of. */
interface InspectedServer {
  Id: string;
  Name: string;
  Config: { Labels?: Record<string, string> };
  HostConfig: { PortBindings?: Record<string, { HostPort?: string }[] | null> | null };
  NetworkSettings: { Networks?: Record<string, unknown> };
}

/** Null for containers that are not qube servers. */
export function serverFactsOf(info: InspectedServer): ServerFacts | null {
  const labels = info.Config.Labels ?? {};
  if (!labels['qube.server']) return null;
  const hostPorts = Object.values(info.HostConfig.PortBindings ?? {}).flatMap((hosts) =>
    (hosts ?? []).flatMap((host) => (host.HostPort ? [Number(host.HostPort)] : []))
  );
  return {
    id: info.Id,
    name: labels['qube.server.name'] || info.Name.replace(/^\//, ''),
    viaTraefik: labels['traefik.enable'] === 'true',
    hostPorts,
    networks: Object.keys(info.NetworkSettings.Networks ?? {}),
  };
}

/** Servers players cannot reach through the tunnel, with the reasons. */
export function findServersOutside(
  servers: ServerFacts[],
  range: PortRange,
  tunnelNetwork: string
): TunnelModel.status['serversOutside'] {
  return servers.flatMap((server) => {
    if (server.viaTraefik) return [];
    const reasons: TunnelModel.status['serversOutside'][number]['reasons'] = [];
    if (server.hostPorts.some((port) => port < range.from || port > range.to)) {
      reasons.push('ports');
    }
    if (!server.networks.includes(tunnelNetwork)) reasons.push('network');
    return reasons.length > 0 ? [{ id: server.id, name: server.name, reasons }] : [];
  });
}

/** Command shown to the user for the VPS (the script URL can be overridden for forks). */
export function vpsSetupCommand(env: Record<string, string | undefined> = process.env): string {
  return `curl -fsSL ${env.QUBE_TUNNEL_SETUP_URL?.trim() || DEFAULT_SETUP_URL} | sudo sh`;
}
