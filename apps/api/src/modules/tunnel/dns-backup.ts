import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../../utils/atomic-write';
import type { LegacyRecord, RecordKey } from './store';

const FILE = 'dns-backup.json';
/** Only DNS values, no secret. */
const FILE_MODE = 0o644;

/**
 * An A record that qube points to the VPS (DOMAIN, *.DOMAIN) with what it was before. Separate
 * from tunnel.json so that it survives disconnecting; an entry only goes once the old values are
 * back at the provider (see domain-records.ts).
 */
export interface BackupEntry extends RecordKey {
  /** The addresses before; empty = the record did not exist (delete it again). */
  values: string[];
  /** TTL before; missing = the zone default. */
  ttl?: number;
}

export const sameRecord = (a: RecordKey, b: RecordKey) => a.zone === b.zone && a.name === b.name;

function parseEntries(value: unknown): BackupEntry[] | null {
  if (!Array.isArray(value)) return null;
  const entries: BackupEntry[] = [];
  for (const e of value) {
    const valid =
      typeof e?.zone === 'string' &&
      typeof e.name === 'string' &&
      Array.isArray(e.values) &&
      e.values.every((v: unknown) => typeof v === 'string') &&
      (e.ttl === undefined || typeof e.ttl === 'number');
    if (!valid) return null;
    entries.push({
      zone: e.zone,
      name: e.name,
      values: [...e.values],
      ...(e.ttl === undefined ? {} : { ttl: e.ttl }),
    });
  }
  return entries;
}

/**
 * The saved entries; none without a file. An unreadable or invalid file throws: it must never
 * count as "nothing saved", the next write would destroy the entries in it.
 */
export async function readBackup(dir: string): Promise<BackupEntry[]> {
  const path = join(dir, FILE);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new Error(`${path} cannot be read: ${error}`);
  }
  let entries: BackupEntry[] | null = null;
  try {
    entries = parseEntries(JSON.parse(text));
  } catch {
    // not JSON: reported below like any other invalid content
  }
  if (!entries) throw new Error(`${path} is invalid, fix or remove it by hand`);
  return entries;
}

export async function writeBackup(dir: string, entries: BackupEntry[]): Promise<void> {
  await writeFileAtomic(join(dir, FILE), JSON.stringify(entries, null, 2), FILE_MODE);
}

/**
 * Takes over the backup of an old tunnel.json (it had no zone: `zone` is the one configured now,
 * empty if none, which never matches and keeps the entry). Entries that already exist stay as
 * they are. Returns the records it covers.
 */
export async function importLegacyRecords(
  dir: string,
  legacy: LegacyRecord[],
  zone: string
): Promise<RecordKey[]> {
  const backup = await readBackup(dir);
  const imported = legacy.map((r) => ({ zone, name: r.name, values: r.values }));
  const added = imported.filter((entry) => !backup.some((b) => sameRecord(b, entry)));
  if (added.length > 0) await writeBackup(dir, [...backup, ...added]);
  return imported.map(({ zone, name }) => ({ zone, name }));
}
