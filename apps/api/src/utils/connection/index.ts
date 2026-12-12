import { planPortSpecs } from '../../games/ports';
import type { AnyGame } from '../../games/types';

export interface PortMapping {
  name: string;
  host: number;
  container: number;
  protocol: 'tcp' | 'udp';
}

const DEFAULT_PUBLIC_HOST = 'localhost';

export function getRootDomain(env: Record<string, string | undefined> = process.env) {
  return env.DOMAIN || null;
}

/** Host name for addresses of servers that have no domain of their own. */
export function getPublicHost(env: Record<string, string | undefined> = process.env) {
  return env.QUBE_PUBLIC_HOST || DEFAULT_PUBLIC_HOST;
}

export function buildDomain(slug: string, rootDomain: string | null): string | null {
  return rootDomain ? `${slug}.${rootDomain}` : null;
}

/** What players type in: https://<domain> for web games behind Traefik, otherwise host:port. */
export function buildAddress(params: {
  game: AnyGame;
  traefik: boolean;
  domain: string | null;
  publicHost: string;
  portMappings: PortMapping[];
}): string | null {
  const { game, traefik, domain, publicHost, portMappings } = params;
  if (game.http && traefik && domain) return `https://${domain}`;

  const primary = planPortSpecs(game, traefik).find((spec) => spec.primary && !spec.internal);
  const mapping = primary && portMappings.find((m) => m.name === primary.name);
  if (!mapping) return null;
  return `${game.http ? 'http://' : ''}${domain ?? publicHost}:${mapping.host}`;
}
