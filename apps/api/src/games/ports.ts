import type { AnyGame, PortSpec, Protocol } from './types';

export const WEB_PORT_NAME = 'web';

/**
 * All ports a server of this game declares. A web game without Traefik gets a published host
 * port instead, so it stays reachable.
 */
export function planPortSpecs(game: AnyGame, traefikActive: boolean): PortSpec[] {
  if (!game.http || traefikActive) return game.ports;
  return [
    ...game.ports,
    { name: WEB_PORT_NAME, container: game.http.port, protocol: 'tcp', primary: true },
  ];
}

/** Every protocol the spec's ports are published for. */
export function protocolsOf(spec: PortSpec): Protocol[] {
  return spec.alsoProtocol ? [spec.protocol, spec.alsoProtocol] : [spec.protocol];
}

/** First container port of a spec whose first host port is `host`. */
export function containerPortOf(spec: PortSpec, host: number): number {
  return spec.sameAsHost ? host : spec.container;
}

/** The host port chosen for `name`; fails fast, a game cannot start on a port it does not have. */
export function requireHostPort(hostPorts: Record<string, number>, name: string): number {
  const port = hostPorts[name];
  if (port === undefined) throw new Error(`no host port for '${name}'`);
  return port;
}
