import { isIpv4, relativeRecordName } from '../../utils/dns';
import type { ConnectionCode } from '../../utils/tunnel/code';

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_HOST_LENGTH = 253;

/** DNS host name: dot-separated labels of 1-63 letters, digits and inner dashes, 253 characters at most. */
function isHostName(host: string): boolean {
  return (
    host.length <= MAX_HOST_LENGTH &&
    host
      .toLowerCase()
      .split('.')
      .every((l) => LABEL.test(l))
  );
}

const AUTO_HOST_LABEL = 'play';

/** The game host typed into the form: null for empty; throws on something that is not a host name. */
export function parseGameHost(input: string | null | undefined): string | null {
  const host = input?.trim().replace(/\.$/, '');
  if (!host) return null;
  if (!isHostName(host)) {
    throw new Error(`Game host '${host}' is not a host name (e.g. play.example.org)`);
  }
  return host.toLowerCase();
}

export interface GameHostPlan {
  /** Host to save; null = players use the VPS host of the code. */
  gameHost: string | null;
  /** A record qube creates for it; null = none. */
  record: { name: string; ip: string } | null;
}

/**
 * Where players connect. A game host from the form is used as it is (the user manages its DNS).
 * Without one, `play.<DOMAIN>` gets an A record to the VPS when DNS automation is available, the
 * domain lies in its zone and the VPS is given as an IPv4 address; otherwise the VPS host itself.
 */
export function planGameHost(params: {
  requested: string | null;
  connection: ConnectionCode;
  domain: string | null;
  /** Zone of the DNS automation; null = not available. */
  zone: string | null;
}): GameHostPlan {
  const { requested, connection, domain, zone } = params;
  if (requested) return { gameHost: requested, record: null };
  if (!zone || !domain || !isIpv4(connection.host)) return { gameHost: null, record: null };
  const gameHost = `${AUTO_HOST_LABEL}.${domain.toLowerCase()}`;
  const name = relativeRecordName(gameHost, zone);
  return name
    ? { gameHost, record: { name, ip: connection.host } }
    : { gameHost: null, record: null };
}
