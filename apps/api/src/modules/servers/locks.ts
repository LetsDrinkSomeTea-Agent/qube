import { status } from 'elysia';

/**
 * One lock per server (its key, see serverKeyOf – it survives the replacement of the container).
 * Settings changes, backups and restores all work on the same container and data, so they must
 * not overlap.
 */
const lockedServers = new Set<string>();

export const BUSY_MESSAGE =
  'Another operation (settings change, backup or restore) is running on this server. Try again when it has finished.';

export const isServerLocked = (key: string): boolean => lockedServers.has(key);

/** Takes the lock; returns the function that releases it, or null when it is taken. */
export function tryLockServer(key: string): (() => void) | null {
  if (lockedServers.has(key)) return null;
  lockedServers.add(key);
  return () => void lockedServers.delete(key);
}

/** Runs `task` while holding the server's lock; 409 when another operation holds it. */
export async function withServerLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const release = tryLockServer(key);
  if (!release) throw status(409, BUSY_MESSAGE);
  try {
    return await task();
  } finally {
    release();
  }
}
