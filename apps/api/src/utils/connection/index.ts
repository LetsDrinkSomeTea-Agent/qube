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

/** Host name for addresses when DOMAIN is not configured. */
export function getPublicHost(env: Record<string, string | undefined> = process.env) {
  return env.QUBE_PUBLIC_HOST || DEFAULT_PUBLIC_HOST;
}

/**
 * Host part of `<host>:<port>` addresses: QUBE_GAME_HOST (e.g. the tunnel VPS), else the base
 * domain itself, else the public host.
 */
export function getConnectionHost(env: Record<string, string | undefined> = process.env) {
  return env.QUBE_GAME_HOST?.trim() || getRootDomain(env) || getPublicHost(env);
}

export function buildDomain(slug: string, rootDomain: string | null): string | null {
  return rootDomain ? `${slug}.${rootDomain}` : null;
}

/**
 * What players type in: https://<domain> for web games behind Traefik, otherwise `<host>:<port>`
 * (`http://` in front for web games). Only web games have a domain of their own.
 */
export function buildAddress(params: {
  game: AnyGame;
  traefik: boolean;
  /** `<slug>.<DOMAIN>` of a web game, null for all other games. */
  domain: string | null;
  /** See getConnectionHost. */
  host: string;
  portMappings: PortMapping[];
}): string | null {
  const { game, traefik, domain, host, portMappings } = params;
  if (game.http && traefik && domain) return `https://${domain}`;

  const primary = planPortSpecs(game, traefik).find((spec) => spec.primary && !spec.internal);
  const mapping = primary && portMappings.find((m) => m.name === primary.name);
  if (!mapping) return null;
  return `${game.http ? 'http://' : ''}${host}:${mapping.host}`;
}
