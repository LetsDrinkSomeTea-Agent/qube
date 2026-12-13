import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isServerKey } from '../backups/names';
import type { AutomationModel } from './model';
import { parseAutomation } from './settings';

/**
 * One JSON file per server key inside the backup folder: it survives the replacement of the
 * container, and the hidden folder is ignored when the backups are listed.
 */
const FOLDER = '.automation';

function fileOf(root: string, key: string): string {
  if (!isServerKey(key)) throw new Error(`'${key}' is not a server key`);
  return join(root, FOLDER, `${key}.json`);
}

/** The saved settings; null when there are none or the file is unusable (logged). */
export async function readAutomation(
  root: string,
  key: string
): Promise<AutomationModel.automation | null> {
  const path = fileOf(root, key);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.warn(`Automation settings ${path} cannot be read, using the defaults: ${error}`);
    return null;
  }
  let settings: AutomationModel.automation | null = null;
  try {
    settings = parseAutomation(JSON.parse(text));
  } catch {
    // not JSON: handled like any other invalid content
  }
  if (!settings) console.warn(`Automation settings ${path} are invalid, using the defaults.`);
  return settings;
}

/** Writes through a temporary file, so a crash never leaves a half-written file. */
export async function writeAutomation(
  root: string,
  key: string,
  settings: AutomationModel.automation
): Promise<void> {
  const path = fileOf(root, key);
  await mkdir(join(root, FOLDER), { recursive: true });
  const temporary = `${path}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(settings, null, 2));
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

export async function deleteAutomation(root: string, key: string): Promise<void> {
  await rm(fileOf(root, key), { force: true });
}
