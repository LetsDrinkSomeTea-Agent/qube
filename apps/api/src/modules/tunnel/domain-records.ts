import {
  DnsService,
  isIpv4,
  relativeRecordName,
  resolveIpv4,
  type DnsProvider,
  type RecordSet,
} from '../../utils/dns';
import type { WebMode } from '../../utils/tunnel/code';
import { readBackup, sameRecord, writeBackup, type BackupEntry } from './dns-backup';
import type { RecordKey } from './store';

/**
 * Web traffic through the tunnel needs DOMAIN and *.DOMAIN to point to the VPS. With DNS
 * automation qube can do that on connect (`pointDomain`): it remembers what the A records were
 * before (dns-backup.json) and puts that back on disconnect.
 * The play.<DOMAIN> record of planGameHost is separate and stays as it is: it is an explicit name,
 * so it wins over the wildcard.
 *
 * Two lists work together, and the old values are never lost between them:
 * - backup (dns-backup.json): every record that is, or may be, on the VPS address, with its old
 *   values. Written BEFORE a record is changed (write-ahead), removed only AFTER the old values
 *   are back at the provider.
 * - managed (tunnel.json): the records that should point to the VPS now.
 * A backup entry that is not managed is pending: settleBackup puts it back (at startup, on every
 * save and disconnect) and retries until that works. States of one record:
 *   no entry, not managed    untouched
 *   entry, managed           on the VPS (normal while connected; a second save keeps the entry)
 *   entry, not managed       to be put back: after disconnect, a failed put back, a failed save
 *                            or a crash between backup and change (then the record still has its
 *                            old values and putting them back changes nothing)
 * A record that already pointed to the VPS without an entry was not set by qube: no entry, not
 * managed, never touched.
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
 * explicitly switched off, or when the code has no web traffic but records are managed; anything
 * else (not asked, not possible, no DNS automation) `keep`.
 */
export function domainRequest(params: {
  /** From the form; undefined = not said. */
  pointDomain: boolean | undefined;
  dnsAvailable: boolean;
  web: WebMode;
  /** See domainRecordNames. */
  names: string[] | null;
  vpsAddress: string | null;
  /** qube manages records from an earlier save. */
  hasManaged: boolean;
}): DomainRequest {
  const { pointDomain, dnsAvailable, web, names, vpsAddress, hasManaged } = params;
  if (!dnsAvailable) return 'keep';
  if (pointDomain === false) return 'restore';
  if (pointDomain === true && web !== 'off' && names && vpsAddress) return 'point';
  // Without web traffic through the tunnel the managed records have no reason to stay on the VPS.
  return web === 'off' && hasManaged ? 'restore' : 'keep';
}

/** Puts a record back: its old addresses (and TTL), or gone if there were none. */
async function putBack(
  dns: DnsProvider,
  record: { name: string; values: string[]; ttl?: number },
  api: RecordsApi
): Promise<void> {
  if (record.values.length > 0) await api.setA(dns, record.name, record.values, record.ttl);
  else await api.deleteA(dns, record.name);
}

const describeValues = (values: string[]) => (values.length > 0 ? values.join(', ') : 'no record');

export interface AppliedRecords {
  /** What to save as managed records. */
  managed: RecordKey[];
  /** Puts the records changed here back (best effort), for a save that fails afterwards. */
  undo: () => Promise<void>;
}

const NOTHING_CHANGED = async () => {};

/**
 * Carries out a request. `keep` and `restore` only decide what stays managed (`restore` hands
 * everything to settleBackup); `point` backs up and changes the records, see pointRecords.
 */
export async function applyDomainRequest(params: {
  dns: DnsProvider | null;
  request: DomainRequest;
  names: string[];
  vpsAddress: string | null;
  managed: RecordKey[];
  dir: string;
  api?: RecordsApi;
}): Promise<AppliedRecords> {
  const { dns, request, names, vpsAddress, managed, dir, api = DnsService } = params;
  if (request === 'restore') return { managed: [], undo: NOTHING_CHANGED };
  if (request === 'keep' || !dns || !vpsAddress) return { managed, undo: NOTHING_CHANGED };
  return pointRecords(dns, names, vpsAddress, dir, api);
}

/** The record already is exactly the VPS address: some other tool or the user set it. */
const alreadyOnVps = (current: RecordSet | null, ip: string) =>
  current?.values.length === 1 && current.values[0] === ip;

/**
 * Points the records to `ip`. Order: read current values, write the backup for the records that
 * have none (a second save must not replace it with the VPS address), only then change them. A
 * record that already pointed to the VPS without a backup is left alone and not managed. A failure
 * puts back what was already changed and throws; the backup stays (see the states above).
 */
async function pointRecords(
  dns: DnsProvider,
  names: string[],
  ip: string,
  dir: string,
  api: RecordsApi
): Promise<AppliedRecords> {
  const backup = await readBackup(dir);
  const before = new Map<string, RecordSet | null>();
  for (const name of names) before.set(name, await api.getA(dns, name));

  const targets: string[] = [];
  const added: BackupEntry[] = [];
  for (const name of names) {
    const current = before.get(name) ?? null;
    const key = { zone: dns.zone, name };
    if (!backup.some((entry) => sameRecord(entry, key))) {
      if (alreadyOnVps(current, ip)) {
        console.warn(`DNS: A ${name} already points to ${ip}, not set by qube, it stays as it is`);
        continue;
      }
      const ttl = current?.ttl;
      added.push({ ...key, values: current?.values ?? [], ...(ttl == null ? {} : { ttl }) });
    }
    targets.push(name);
  }
  if (added.length > 0) await writeBackup(dir, [...backup, ...added]);

  const changed: string[] = [];
  const undo = async () => {
    for (const name of changed.reverse()) {
      try {
        const old = before.get(name);
        await putBack(dns, { name, values: old?.values ?? [], ttl: old?.ttl ?? undefined }, api);
      } catch (error) {
        console.warn(`DNS: A record ${name} could not be rolled back: ${messageOf(error)}`);
      }
    }
  };
  try {
    for (const name of targets) {
      changed.push(name);
      await api.setA(dns, name, ip);
      console.info(`DNS: A ${name} -> ${ip}`);
    }
  } catch (error) {
    await undo();
    throw error;
  }
  return { managed: targets.map((name) => ({ zone: dns.zone, name })), undo };
}

/**
 * Puts every backed-up record back that is not managed (any more) and removes its entry once the
 * old values are back at the provider. Best effort and repeatable: an entry whose put back fails
 * (or is not possible: no DNS automation, other zone) stays, the log says what to set by hand,
 * and the next call tries again. Never throws.
 */
export async function settleBackup(
  dns: DnsProvider | null,
  managed: RecordKey[],
  dir: string,
  api: RecordsApi = DnsService
): Promise<void> {
  let backup: BackupEntry[];
  try {
    backup = await readBackup(dir);
  } catch (error) {
    console.warn(`DNS: old A records cannot be put back: ${messageOf(error)}`);
    return;
  }
  const pending = backup.filter((entry) => !managed.some((m) => sameRecord(m, entry)));
  const done = new Set<BackupEntry>();
  for (const entry of pending) {
    if (await restoreEntry(dns, entry, api)) done.add(entry);
  }
  if (done.size === 0) return;
  try {
    await writeBackup(
      dir,
      backup.filter((entry) => !done.has(entry))
    );
  } catch (error) {
    // The entries stay, the next call puts the same values back again.
    console.warn(`DNS: the backup of the old A records was not updated: ${messageOf(error)}`);
  }
}

/** True when the old values are back. */
async function restoreEntry(
  dns: DnsProvider | null,
  entry: BackupEntry,
  api: RecordsApi
): Promise<boolean> {
  const was = describeValues(entry.values);
  try {
    if (!dns) throw new Error('DNS automation is not configured any more');
    if (entry.zone !== dns.zone) {
      throw new Error(`it belongs to zone '${entry.zone}', the configured zone is '${dns.zone}'`);
    }
    await putBack(dns, entry, api);
    console.info(`DNS: A ${entry.name} back to ${was}`);
    return true;
  } catch (error) {
    console.warn(
      `DNS: A record ${entry.name} (zone ${entry.zone}) was not restored (was: ${was}), kept for the next try or fix it by hand: ${messageOf(error)}`
    );
    return false;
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
