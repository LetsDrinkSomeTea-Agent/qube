import {
  DnsService,
  isIpv4,
  relativeRecordName,
  resolveIpv4,
  type DnsProvider,
} from '../../utils/dns';
import type { WebMode } from '../../utils/tunnel/code';
import type { PreviousRecord } from './store';

/**
 * Web traffic through the tunnel needs DOMAIN and *.DOMAIN to point to the VPS. With DNS
 * automation qube can do that on connect (`pointDomain`): it remembers what the A records were
 * before (PreviousRecord, in tunnel.json) and puts that back on disconnect.
 * The play.<DOMAIN> record of planGameHost is separate and stays as it is: it is an explicit name,
 * so it wins over the wildcard.
 */

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

type RecordsApi = Pick<typeof DnsService, 'getA' | 'setA' | 'deleteA'>;

/** What a save asks of the records: point them to the VPS, put them back, or leave them alone. */
export type DomainRequest = 'point' | 'restore' | 'keep';

/**
 * Names of the records for DOMAIN and *.DOMAIN, relative to the zone (`@` and `*` for the zone
 * apex); null when there is no DOMAIN or it lies outside the zone.
 */
export function domainRecordNames(domain: string | null, zone: string | null): string[] | null {
  if (!domain || !zone) return null;
  const name = relativeRecordName(domain.toLowerCase(), zone.toLowerCase());
  if (!name) return null;
  return name === '@' ? ['@', '*'] : [name, `*.${name}`];
}

/**
 * `point` only when asked for, with web traffic in the code and everything known; `restore` when
 * explicitly switched off; anything else (not asked, not possible, no DNS automation) `keep`.
 */
export function domainRequest(params: {
  /** From the form; undefined = not said. */
  pointDomain: boolean | undefined;
  dnsAvailable: boolean;
  web: WebMode;
  /** See domainRecordNames. */
  names: string[] | null;
  vpsAddress: string | null;
}): DomainRequest {
  const { pointDomain, dnsAvailable, web, names, vpsAddress } = params;
  if (!dnsAvailable) return 'keep';
  if (pointDomain === false) return 'restore';
  return pointDomain === true && web !== 'off' && names && vpsAddress ? 'point' : 'keep';
}

export interface DomainPlan {
  /** Records to point to the VPS (their current values are read and kept first). */
  point: string[];
  /** Records qube managed that go back to their old values (no longer wanted). */
  release: PreviousRecord[];
  /** Records that stay managed with the backup they already have. */
  retain: PreviousRecord[];
}

/** `names` (see domainRecordNames) matter for `point` only; `managed` are the records saved so far. */
export function planDomainRecords(
  request: DomainRequest,
  names: string[],
  managed: PreviousRecord[]
): DomainPlan {
  if (request === 'keep') return { point: [], release: [], retain: managed };
  if (request === 'restore') return { point: [], release: managed, retain: [] };
  const wanted = (r: PreviousRecord) => names.includes(r.name);
  return {
    point: names,
    release: managed.filter((r) => !wanted(r)),
    retain: managed.filter(wanted),
  };
}

/**
 * The managed records after the plan: what stays keeps its backup (a second save must not
 * replace it with the VPS address), new ones back up what `current` had (missing = no record).
 */
export function managedAfter(
  plan: DomainPlan,
  current: Record<string, string[]>
): PreviousRecord[] {
  const retained = new Set(plan.retain.map((r) => r.name));
  const added = plan.point
    .filter((name) => !retained.has(name))
    .map((name) => ({ name, values: current[name] ?? [] }));
  return [...plan.retain, ...added];
}

/** Puts a record back: its old addresses, or gone if there were none. */
async function putBack(
  dns: DnsProvider,
  record: PreviousRecord,
  api: RecordsApi = DnsService
): Promise<void> {
  if (record.values.length > 0) await api.setA(dns, record.name, record.values);
  else await api.deleteA(dns, record.name);
}

export interface AppliedRecords {
  /** What to save as previousRecords. */
  managed: PreviousRecord[];
  /** Puts the records changed here back (best effort), for a save that fails afterwards. */
  undo: () => Promise<void>;
}

/**
 * Reads the current records, then points `plan.point` to `ip`. Without anything to point nothing is
 * touched. A failure puts back what was already changed and throws, so no half state remains.
 */
export async function pointRecords(
  dns: DnsProvider | null,
  plan: DomainPlan,
  ip: string | null,
  api: RecordsApi = DnsService
): Promise<AppliedRecords> {
  if (!dns || !ip || plan.point.length === 0) {
    return { managed: plan.retain, undo: async () => {} };
  }
  const current: Record<string, string[]> = {};
  for (const name of plan.point) current[name] = (await api.getA(dns, name)) ?? [];
  const changed: PreviousRecord[] = [];
  const undo = async () => {
    for (const record of changed.reverse()) {
      try {
        await putBack(dns, record, api);
      } catch (error) {
        console.warn(`DNS: A record ${record.name} could not be rolled back: ${messageOf(error)}`);
      }
    }
  };
  try {
    for (const name of plan.point) {
      changed.push({ name, values: current[name]! });
      await api.setA(dns, name, ip);
      console.info(`DNS: A ${name} -> ${ip}`);
    }
  } catch (error) {
    await undo();
    throw error;
  }
  return { managed: managedAfter(plan, current), undo };
}

/**
 * Puts records back after the tunnel state is saved. Best effort per record: a record left on the
 * VPS address only costs the web access, the log says what to set by hand.
 */
export async function releaseRecords(
  dns: DnsProvider | null,
  records: PreviousRecord[],
  api: RecordsApi = DnsService
): Promise<void> {
  for (const record of records) {
    const was = record.values.length > 0 ? record.values.join(', ') : 'no record';
    try {
      if (!dns) throw new Error('DNS automation is not configured any more');
      await putBack(dns, record, api);
      console.info(`DNS: A ${record.name} back to ${was}`);
    } catch (error) {
      console.warn(
        `DNS: A record ${record.name} was not restored (was: ${was}), fix it by hand: ${messageOf(error)}`
      );
    }
  }
}

/** The VPS as IPv4 for DNS records: the host of the code itself, else its first A record; null if unknown. */
export async function resolveVpsAddress(
  host: string,
  resolve: (host: string) => Promise<string[]> = resolveIpv4
): Promise<string | null> {
  if (isIpv4(host)) return host;
  return (await resolve(host))[0] ?? null;
}
