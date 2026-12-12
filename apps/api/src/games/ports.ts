import type { AnyGame, PortSpec } from './types';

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
