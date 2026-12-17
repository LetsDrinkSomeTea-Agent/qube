import { getSavedTunnel, type ActiveTunnel } from '../../modules/tunnel/store';

type Env = Record<string, string | undefined>;

export const DEFAULT_TUNNEL_NETWORK = 'qube-tunnel';
export const DEFAULT_TUNNEL_SUBNET = '172.31.77.0/24';

/**
 * Game servers reached through the tunnel companion (see tunnel/README.md): they run in a Docker
 * network of their own, whose traffic the tunnel service routes via WireGuard to the VPS.
 */
export interface TunnelConfig {
  network: string;
  /** IPv4 CIDR of the network; the tunnel service routes this source range. */
  subnet: string;
}

const CIDR = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

function isIpv4Cidr(value: string): boolean {
  const match = CIDR.exec(value);
  if (!match) return false;
  const [a, b, c, d, bits] = match.slice(1).map(Number) as [number, number, number, number, number];
  return [a, b, c, d].every((octet) => octet <= 255) && bits >= 8 && bits <= 30;
}

/** Docker subnet of the tunnelled servers (QUBE_TUNNEL_SUBNET); throws on a bad value. */
export function readTunnelSubnet(env: Env = process.env): string {
  const subnet = env.QUBE_TUNNEL_SUBNET?.trim() || DEFAULT_TUNNEL_SUBNET;
  if (!isIpv4Cidr(subnet)) {
    throw new Error(
      `QUBE_TUNNEL_SUBNET must be an IPv4 CIDR like ${DEFAULT_TUNNEL_SUBNET}, got '${subnet}'`
    );
  }
  return subnet;
}

/** On when a connection code is saved (web UI); throws on a bad subnet even when off. */
export function readTunnelConfig(
  env: Env = process.env,
  saved: ActiveTunnel | null = getSavedTunnel()
): TunnelConfig | null {
  const subnet = readTunnelSubnet(env);
  if (!saved) return null;
  return { network: env.QUBE_TUNNEL_NETWORK?.trim() || DEFAULT_TUNNEL_NETWORK, subnet };
}

/** Host players type in: the saved game host, else the VPS host of the connection code. */
export function effectiveGameHost(saved: ActiveTunnel): string {
  return saved.gameHost || saved.connection.host;
}

/**
 * Docker network of a new server container: web games behind Traefik stay in the server network
 * (Traefik reaches them there), every other game goes through the tunnel when it is on.
 */
export function networkForServer(params: {
  viaTraefik: boolean;
  serverNetwork: string;
  tunnel: TunnelConfig | null;
}): string {
  const { viaTraefik, serverNetwork, tunnel } = params;
  return tunnel && !viaTraefik ? tunnel.network : serverNetwork;
}
