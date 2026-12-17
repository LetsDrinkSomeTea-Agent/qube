import { planPortSpecs } from '../../games/ports';
import type { AnyGame } from '../../games/types';
import { getSavedTunnel, type ActiveTunnel } from '../../modules/tunnel/store';
import { effectiveGameHost } from '../tunnel';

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
 * Host part of `<host>:<port>` addresses: the host of the saved tunnel (game host or VPS), else
 * QUBE_GAME_HOST, else the base domain itself, else the public host.
 */
export function getConnectionHost(
  env: Record<string, string | undefined> = process.env,
  saved: ActiveTunnel | null = getSavedTunnel()
) {
  if (saved) return effectiveGameHost(saved);
  return env.QUBE_GAME_HOST?.trim() || getRootDomain(env) || getPublicHost(env);
}

export function buildDomain(slug: string, rootDomain: string | null): string | null {
  return rootDomain ? `${slug}.${rootDomain}` : null;
}

/** Label holding the SRV record (relative to the DNS zone) of a server, see utils/dns. */
export const SRV_LABEL = 'qube.server.srv';

/**
 * The server's own domain: web games have one, games with an SRV record, too. Older port servers
 * may still carry the label without using it.
 */
export function serverDomainOf(game: AnyGame | undefined, labels: Record<string, string>) {
  const hasDomain = game?.http || (game?.srv && labels[SRV_LABEL]);
  return hasDomain ? labels['qube.server.domain'] || null : null;
}

/**
 * What players type in: https://<domain> for web games behind Traefik, the bare domain for games
 * with an SRV record, otherwise `<host>:<port>` (`http://` in front for web games).
 */
export function buildAddress(params: {
  game: AnyGame;
  traefik: boolean;
  /** `<slug>.<DOMAIN>` of a web game or a game with an SRV record, else null. */
  domain: string | null;
  /** See getConnectionHost. */
  host: string;
  portMappings: PortMapping[];
}): string | null {
  const { game, traefik, domain, host, portMappings } = params;
  if (game.http && traefik && domain) return `https://${domain}`;
  if (!game.http && game.srv && domain) return domain;

  const primary = planPortSpecs(game, traefik).find((spec) => spec.primary && !spec.internal);
  const mapping = primary && portMappings.find((m) => m.name === primary.name);
  if (!mapping) return null;
  return `${game.http ? 'http://' : ''}${host}:${mapping.host}`;
}
