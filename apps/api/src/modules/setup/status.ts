import type { PortRange } from '../../utils/ports/range';
import type { WebMode } from '../../utils/tunnel/code';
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
  /** Web mode of the saved tunnel code; null without a tunnel. */
  tunnelWeb: WebMode | null;
  /** IPv4 of the VPS, null if unknown. */
  vpsAddress: string | null;
  /** A records of DOMAIN as the resolver sees them; empty when it does not resolve. */
  domainAddresses: string[];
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

/** Reachability tunnel with web traffic in the connection code. */
const webThroughTunnel = ({ saved, tunnelWeb }: SetupInput) =>
  saved.reachability === 'tunnel' && tunnelWeb !== null && tunnelWeb !== 'off';

function httpsCheck(input: SetupInput): Check {
  const { traefikActive, traefikEnabled, domain } = input;
  if (traefikActive) {
    const via = webThroughTunnel(input) ? ' (through the tunnel)' : '';
    return ok(`HTTPS via Traefik for ${domain}${via}`);
  }
  const reason = traefikEnabled ? 'DOMAIN is not set' : 'TRAEFIK_ENABLED is not true';
  return optional(`HTTPS is off because ${reason}. ${HTTPS_OFF_EFFECT}`);
}

function domainDnsCheck(input: SetupInput): Check {
  const { saved, domain, tunnelWeb, vpsAddress, domainAddresses } = input;
  if (!domain) return { state: 'off', detail: 'DOMAIN is not set' };
  const resolves = domainAddresses.length > 0;
  const found = resolves
    ? `${domain} resolves to ${domainAddresses.join(', ')}`
    : `${domain} does not resolve`;
  if (saved.reachability === 'tunnel') {
    if (tunnelWeb === null)
      return optional('Connect the tunnel first, then DOMAIN must point to the VPS');
    if (tunnelWeb === 'off') {
      return optional(
        'The web UI and browser games do not go through the tunnel: the connection code has no web forwarding (an older code). Run the VPS script again and paste the new code'
      );
    }
    const target = vpsAddress ? `the VPS ${vpsAddress}` : 'the VPS';
    if (vpsAddress && domainAddresses.includes(vpsAddress)) {
      return ok(`${domain} points to the VPS (${vpsAddress})`);
    }
    return action(`${found}, it must point to ${target} – also *.${domain}`);
  }
  const needed = 'it must be your public IP with ports 80/443 forwarded';
  const detail = `${found}; ${needed}`;
  // Only the router choice makes a missing record a to-do; without a choice it is information.
  return saved.reachability === 'router' && !resolves ? action(detail) : optional(detail);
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
      domainDns: domainDnsCheck(input),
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
