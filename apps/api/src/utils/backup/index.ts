import { slugify } from '../slug';

/** `YYYYMMDD-HHmm` in UTC. */
export function formatBackupTimestamp(date: Date): string {
  const iso = date.toISOString(); // 2026-12-12T17:54:07.090Z (UTC)
  return `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 16).replace(':', '')}`;
}

export function buildBackupFileName(serverName: string, date: Date = new Date()): string {
  return `${slugify(serverName)}-${formatBackupTimestamp(date)}.tar`;
}
