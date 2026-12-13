import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  backupKindOf,
  buildBackupId,
  buildServerDirName,
  compareNewestFirst,
  isBackupId,
  isServerKey,
  selectBackupsToDelete,
  selectOldPreRestoreBackups,
} from './names';
import type { BackupKind } from './names';

export interface BackupEntry {
  /** File name, e.g. `20261212-0400.tar.gz`. */
  id: string;
  createdAt: string;
  sizeBytes: number;
  kind: BackupKind;
}

/** Thrown for ids and keys that are not what Qube generates (path traversal, typos). */
export class InvalidBackupReference extends Error {}

function assertServerKey(key: string) {
  if (!isServerKey(key)) throw new InvalidBackupReference(`'${key}' is not a server key`);
}

function assertBackupId(id: string) {
  if (!isBackupId(id)) throw new InvalidBackupReference(`'${id}' is not a backup id`);
}

/** The existing folder of the server (it may carry an older name), or null. */
async function findServerDir(root: string, key: string): Promise<string | null> {
  assertServerKey(key);
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const match = entries.find((entry) => entry.isDirectory() && entry.name.endsWith(`-${key}`));
  return match ? join(root, match.name) : null;
}

/** Newest first; empty when the server has no backups yet. */
export async function listBackups(root: string, key: string): Promise<BackupEntry[]> {
  const dir = await findServerDir(root, key);
  if (!dir) return [];
  const names = (await readdir(dir)).filter(isBackupId);
  const entries = await Promise.all(
    names.map(async (id) => {
      const info = await stat(join(dir, id));
      return {
        id,
        createdAt: info.mtime.toISOString(),
        sizeBytes: info.size,
        kind: backupKindOf(id),
      };
    })
  );
  return entries.sort((a, b) => compareNewestFirst(a.id, b.id));
}

/** Absolute path of an existing backup file, or null. */
export async function findBackupFile(
  root: string,
  key: string,
  id: string
): Promise<string | null> {
  assertBackupId(id);
  const dir = await findServerDir(root, key);
  if (!dir) return null;
  const path = join(dir, id);
  return (await stat(path).catch(() => null))?.isFile() ? path : null;
}

/**
 * Writes the stream as a new backup (through a temporary file, so a failed run leaves no broken
 * backup behind). A backup of the same minute is replaced.
 */
export async function writeBackup(
  root: string,
  server: { key: string; name: string },
  source: Readable,
  now: Date = new Date(),
  kind: BackupKind = 'backup'
): Promise<BackupEntry> {
  assertServerKey(server.key);
  const dir =
    (await findServerDir(root, server.key)) ??
    join(root, buildServerDirName(server.name, server.key));
  await mkdir(dir, { recursive: true });

  const id = buildBackupId(now, kind);
  const temporary = join(dir, `.${id}.partial`);
  try {
    await pipeline(source, createWriteStream(temporary));
    await rename(temporary, join(dir, id));
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  const info = await stat(join(dir, id));
  return { id, createdAt: info.mtime.toISOString(), sizeBytes: info.size, kind };
}

/** Returns false when there was no such backup. */
export async function deleteBackup(root: string, key: string, id: string): Promise<boolean> {
  const path = await findBackupFile(root, key, id);
  if (!path) return false;
  await unlink(path);
  return true;
}

/** Deletes the backups beyond the newest `keep`; returns the deleted ids. */
export async function pruneBackups(root: string, key: string, keep: number): Promise<string[]> {
  const ids = (await listBackups(root, key)).map((entry) => entry.id);
  const doomed = selectBackupsToDelete(ids, keep);
  for (const id of doomed) await deleteBackup(root, key, id);
  return doomed;
}

/** Deletes the safety backups except the newest; returns the deleted ids. */
export async function pruneOldPreRestoreBackups(root: string, key: string): Promise<string[]> {
  const ids = (await listBackups(root, key)).map((entry) => entry.id);
  const doomed = selectOldPreRestoreBackups(ids);
  for (const id of doomed) await deleteBackup(root, key, id);
  return doomed;
}

/** Removes all backups of a server together with their folder. */
export async function removeServerBackups(root: string, key: string): Promise<void> {
  const dir = await findServerDir(root, key);
  if (dir) await rm(dir, { recursive: true, force: true });
}
