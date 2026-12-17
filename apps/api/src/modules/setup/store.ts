import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeFileAtomic } from '../../utils/atomic-write';
import type { SetupModel } from './model';

const FILE = 'setup.json';
const FILE_MODE = 0o644;

/** What the onboarding stores; everything else in the status is derived from the configuration. */
export interface SavedSetup {
  reachability: SetupModel.reachability | null;
  completedAt: string | null;
}

const DEFAULT_SETUP: SavedSetup = { reachability: null, completedAt: null };

function parseSaved(value: unknown): SavedSetup | null {
  if (typeof value !== 'object' || value === null) return null;
  const { reachability, completedAt } = value as Record<string, unknown>;
  const validReachability =
    reachability === null || reachability === 'router' || reachability === 'tunnel';
  if (!validReachability || !(completedAt === null || typeof completedAt === 'string')) return null;
  return { reachability, completedAt };
}

/** The saved choice; the default when there is none or the file is unusable (logged). */
export async function readSetupFile(dir: string): Promise<SavedSetup> {
  const path = join(dir, FILE);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`Setup settings ${path} cannot be read, using the defaults: ${error}`);
    }
    return { ...DEFAULT_SETUP };
  }
  try {
    const saved = parseSaved(JSON.parse(text));
    if (saved) return saved;
  } catch {
    // not JSON: handled like any other invalid content
  }
  console.warn(`Setup settings ${path} are invalid, using the defaults.`);
  return { ...DEFAULT_SETUP };
}

export async function writeSetupFile(dir: string, saved: SavedSetup): Promise<void> {
  await writeFileAtomic(join(dir, FILE), JSON.stringify(saved, null, 2), FILE_MODE);
}

/** The saved choice with an update applied: `completed` true keeps an existing completion time. */
export function applyUpdate(
  saved: SavedSetup,
  update: SetupModel.updateBody,
  now: Date
): SavedSetup {
  const completedAt =
    update.completed === undefined
      ? saved.completedAt
      : update.completed
        ? (saved.completedAt ?? now.toISOString())
        : null;
  return { reachability: update.reachability ?? saved.reachability, completedAt };
}
