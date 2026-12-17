import type { PortRange } from '../../utils/ports/range';
import type { SetupModel } from './model';
import type { SavedSetup } from './store';
import type { TunnelModel } from '../tunnel/model';

type Check = SetupModel.status['checks'][keyof SetupModel.status['checks']];

/** Everything the status is derived from, read by the caller (keeps buildSetupStatus pure). */
export interface SetupInput {
  saved: SavedSetup;
  /** DOMAIN. */
  domain: string | null;
  traefikActive: boolean;
  /** TRAEFIK_ENABLED=true; with DOMAIN it makes traefikActive. */
  traefikEnabled: boolean;
  /** Provider and zone of a complete QUBE_DNS_PROVIDER, or the error message of an incomplete one. */
  dns: { provider: string; zone: string; srvActive: boolean } | { error: string } | null;
  curseforgeKeySet: boolean;
  /** Null unless the tunnel was asked for. */
  tunnelState: TunnelModel.state | null;
  dockerReachable: boolean;
  servers: number;
  memoryTotalMb: number;
  cpus: number;
  gameHost: string;
  portRange: PortRange | null;
}

const ok = (detail: string): Check => ({ state: 'ok', detail });
const action = (detail: string): Check => ({ state: 'action', detail });
const optional = (detail: string): Check => ({ state: 'optional', detail });

function dockerCheck({ dockerReachable }: SetupInput): Check {
  return dockerReachable
    ? ok('Docker is reachable through /var/run/docker.sock')
    : action('Docker is not reachable through /var/run/docker.sock');
}

function domainCheck({ domain }: SetupInput): Check {
  return domain ? ok(`Web UI at ${domain}`) : action('Set DOMAIN to the address of the web UI');
}

const HTTPS_OFF_EFFECT =
  'The web UI runs over plain HTTP unless a proxy of your own is in front, and web games use host ports';

function httpsCheck({ traefikActive, traefikEnabled, domain }: SetupInput): Check {
  if (traefikActive) return ok(`HTTPS via Traefik for ${domain}`);
  const reason = traefikEnabled ? 'DOMAIN is not set' : 'TRAEFIK_ENABLED is not true';
  return optional(`HTTPS is off because ${reason}. ${HTTPS_OFF_EFFECT}`);
}

function dnsCheck({ dns }: SetupInput): Check {
  if (!dns) {
    return optional(
      'Set QUBE_DNS_PROVIDER/QUBE_DNS_ZONE for an automatic play.<domain> record and SRV records'
    );
  }
  if ('error' in dns) return action(dns.error);
  const srv = dns.srvActive
    ? 'SRV records are active'
    : 'SRV records stay off until the game host is a host name';
  return ok(`${dns.provider} zone ${dns.zone}; ${srv}`);
}

function curseforgeCheck({ curseforgeKeySet }: SetupInput): Check {
  return curseforgeKeySet
    ? ok('CF_API_KEY is set')
    : optional('Set CF_API_KEY to search modpacks in the deploy form');
}

function tunnelCheck({ saved, tunnelState }: SetupInput): Check {
  if (saved.reachability === 'router')
    return { state: 'off', detail: 'Port forwarding at the router' };
  if (saved.reachability === null) {
    return optional('Choose how players reach the servers: router or tunnel');
  }
  return tunnelState === 'connected'
    ? ok('Tunnel is connected')
    : action(`Tunnel is not connected (state: ${tunnelState ?? 'unknown'})`);
}

function portRangeCheck({ saved, portRange }: SetupInput): Check {
  if (portRange) return ok(`New servers get ports ${portRange.from}-${portRange.to}`);
  if (saved.reachability === 'tunnel') return action('The tunnel provides no port range');
  return optional(
    saved.reachability === 'router'
      ? 'Set QUBE_PORT_RANGE so you only forward one range at the router'
      : 'Set QUBE_PORT_RANGE to limit the host ports of new servers'
  );
}

function firstServerCheck({ servers }: SetupInput): Check {
  return servers > 0
    ? ok(`${servers} ${servers === 1 ? 'server exists' : 'servers exist'}`)
    : action('Deploy your first server');
}

/** The checks and figures of the onboarding; no I/O, so every branch can be tested. */
export function buildSetupStatus(input: SetupInput): SetupModel.status {
  return {
    reachability: input.saved.reachability,
    completedAt: input.saved.completedAt,
    checks: {
      docker: dockerCheck(input),
      domain: domainCheck(input),
      https: httpsCheck(input),
      dns: dnsCheck(input),
      curseforge: curseforgeCheck(input),
      tunnel: tunnelCheck(input),
      portRange: portRangeCheck(input),
      firstServer: firstServerCheck(input),
    },
    gameHost: input.gameHost,
    portRange: input.portRange,
    memoryTotalMb: input.memoryTotalMb,
    cpus: input.cpus,
    servers: input.servers,
  };
}
