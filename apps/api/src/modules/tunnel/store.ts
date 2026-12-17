import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeConnectionCode, type ConnectionCode } from '../../utils/tunnel/code';

const DEFAULT_DIR = './data/config';
const FILE = 'tunnel.json';
const FILE_MODE = 0o600;

/** What survives a restart: the code holds the private key, hence mode 0600. */
export interface SavedTunnel {
  code: string;
  /** Host name players type in; null = derive it (see effectiveGameHost). */
  gameHost: string | null;
  /** A record created by qube for `gameHost`, relative to the DNS zone; null if none. */
  dnsRecord: string | null;
  savedAt: string;
}

/** The saved tunnel with its decoded code (validated once, when it is loaded). */
export type ActiveTunnel = SavedTunnel & { connection: ConnectionCode };

type Env = Record<string, string | undefined>;

/** Folder for settings made in the web UI (a volume in the container, see docker-compose.yml). */
export function readConfigDir(env: Env = process.env): string {
  return env.QUBE_CONFIG_DIR || DEFAULT_DIR;
}

function parseSaved(value: unknown): SavedTunnel | null {
  if (typeof value !== 'object' || value === null) return null;
  const { code, gameHost, dnsRecord, savedAt } = value as Record<string, unknown>;
  const optionalText = (v: unknown) => v === null || typeof v === 'string';
  if (typeof code !== 'string' || typeof savedAt !== 'string') return null;
  if (!optionalText(gameHost) || !optionalText(dnsRecord)) return null;
  return { code, gameHost: gameHost ?? null, dnsRecord: dnsRecord ?? null, savedAt };
}

/** The saved tunnel; null when there is none or the file is unusable (logged). */
export async function readTunnelFile(dir: string): Promise<ActiveTunnel | null> {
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
    const saved = parseSaved(JSON.parse(text));
    if (saved) return { ...saved, connection: decodeConnectionCode(saved.code) };
  } catch {
    // not JSON or a bad code: handled like any other invalid content
  }
  console.warn(`Tunnel settings ${path} are invalid, tunnel stays off.`);
  return null;
}

/** Writes through a temporary file, so a crash never leaves a half-written file. */
async function writeTunnelFile(dir: string, saved: SavedTunnel): Promise<void> {
  const path = join(dir, FILE);
  const temporary = `${path}.tmp`;
  await mkdir(dir, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(saved, null, 2), { mode: FILE_MODE });
    await chmod(temporary, FILE_MODE);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

let current: ActiveTunnel | null = null;

/** The current state; synchronous, so the pure helpers of utils/* can take it as a default. */
export function getSavedTunnel(): ActiveTunnel | null {
  return current;
}

/** Startup: reads the file into memory. */
export async function loadSavedTunnel(dir: string): Promise<ActiveTunnel | null> {
  current = await readTunnelFile(dir);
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
