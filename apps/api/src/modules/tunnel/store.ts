import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../../utils/atomic-write';
import { decodeConnectionCode, type ConnectionCode } from '../../utils/tunnel/code';

const DEFAULT_DIR = './data/config';
const FILE = 'tunnel.json';
const FILE_MODE = 0o600;

/** An A record in a DNS zone; `name` is relative to the zone, `@` for the zone itself. */
export interface RecordKey {
  zone: string;
  name: string;
}

/**
 * Backup format of versions that kept the old values in tunnel.json (no zone, no TTL). Only read,
 * to move it to dns-backup.json (see loadSavedTunnel); never written any more.
 */
export interface LegacyRecord {
  name: string;
  values: string[];
}

/** What survives a restart: the code holds the private key, hence mode 0600. */
export interface SavedTunnel {
  code: string;
  /** Host name players type in; null = derive it (see effectiveGameHost). */
  gameHost: string | null;
  /** A record created by qube for `gameHost`, relative to the DNS zone; null if none. */
  dnsRecord: string | null;
  /**
   * Records qube points to the VPS for DOMAIN (the old values are in dns-backup.json, which
   * outlives this file); empty = qube does not manage any.
   */
  managedRecords: RecordKey[];
  savedAt: string;
}

/** The saved tunnel with its decoded code (validated once, when it is loaded). */
export type ActiveTunnel = SavedTunnel & { connection: ConnectionCode };

type Env = Record<string, string | undefined>;

/** Folder for settings made in the web UI (a volume in the container, see docker-compose.yml). */
export function readConfigDir(env: Env = process.env): string {
  return env.QUBE_CONFIG_DIR || DEFAULT_DIR;
}

function parseLegacyRecords(value: unknown): LegacyRecord[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const valid = value.every(
    (r) =>
      typeof r?.name === 'string' &&
      Array.isArray(r.values) &&
      r.values.every((v: unknown) => typeof v === 'string')
  );
  return valid ? value.map((r) => ({ name: r.name, values: [...r.values] })) : null;
}

function parseManagedRecords(value: unknown): RecordKey[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const valid = value.every((r) => typeof r?.zone === 'string' && typeof r.name === 'string');
  return valid ? value.map((r) => ({ zone: r.zone, name: r.name })) : null;
}

function parseSaved(value: unknown): { saved: SavedTunnel; legacy: LegacyRecord[] } | null {
  if (typeof value !== 'object' || value === null) return null;
  const { code, gameHost, dnsRecord, managedRecords, previousRecords, savedAt } = value as Record<
    string,
    unknown
  >;
  const optionalText = (v: unknown) => v === null || typeof v === 'string';
  if (typeof code !== 'string' || typeof savedAt !== 'string') return null;
  if (!optionalText(gameHost) || !optionalText(dnsRecord)) return null;
  const managed = parseManagedRecords(managedRecords);
  const legacy = parseLegacyRecords(previousRecords);
  if (!managed || !legacy) return null;
  const saved = {
    code,
    gameHost: gameHost ?? null,
    dnsRecord: dnsRecord ?? null,
    managedRecords: managed,
    savedAt,
  };
  return { saved, legacy };
}

/** The saved tunnel and the old-format backup it still carries; null when there is none or the file is unusable (logged). */
async function readTunnelFile(
  dir: string
): Promise<{ active: ActiveTunnel; legacy: LegacyRecord[] } | null> {
  const path = join(dir, FILE);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.warn(`Tunnel settings ${path} cannot be read, tunnel stays off: ${error}`);
    return null;
  }
  try {
    const parsed = parseSaved(JSON.parse(text));
    if (parsed) {
      const active = { ...parsed.saved, connection: decodeConnectionCode(parsed.saved.code) };
      return { active, legacy: parsed.legacy };
    }
  } catch {
    // not JSON or a bad code: handled like any other invalid content
  }
  console.warn(`Tunnel settings ${path} are invalid, tunnel stays off.`);
  return null;
}

async function writeTunnelFile(dir: string, saved: SavedTunnel): Promise<void> {
  await writeFileAtomic(join(dir, FILE), JSON.stringify(saved, null, 2), FILE_MODE);
}

let current: ActiveTunnel | null = null;

/** The current state; synchronous, so the pure helpers of utils/* can take it as a default. */
export function getSavedTunnel(): ActiveTunnel | null {
  return current;
}

/** Moves an old-format backup somewhere safe and returns the records it makes managed. */
export type MigrateLegacy = (records: LegacyRecord[]) => Promise<RecordKey[]>;

/**
 * Startup: reads the file into memory. An old-format backup in it is handed to `migrate` first;
 * only when that worked is the file rewritten without it, so a failure loses nothing (it throws
 * and the next start tries again).
 */
export async function loadSavedTunnel(
  dir: string,
  migrate: MigrateLegacy = async () => []
): Promise<ActiveTunnel | null> {
  const file = await readTunnelFile(dir);
  current = file?.active ?? null;
  if (file && file.legacy.length > 0) {
    const { active } = file;
    const known = (key: RecordKey) =>
      active.managedRecords.some((r) => r.zone === key.zone && r.name === key.name);
    const migrated = (await migrate(file.legacy)).filter((key) => !known(key));
    current = await saveTunnel(dir, {
      code: active.code,
      gameHost: active.gameHost,
      dnsRecord: active.dnsRecord,
      managedRecords: [...active.managedRecords, ...migrated],
      savedAt: active.savedAt,
    });
  }
  return current;
}

/** Writes the file first; the in-memory state only changes when that worked. Throws on a bad code. */
export async function saveTunnel(dir: string, saved: SavedTunnel): Promise<ActiveTunnel> {
  const active = { ...saved, connection: decodeConnectionCode(saved.code) };
  await writeTunnelFile(dir, saved);
  current = active;
  return active;
}

export async function removeSavedTunnel(dir: string): Promise<void> {
  await rm(join(dir, FILE), { force: true });
  current = null;
}
