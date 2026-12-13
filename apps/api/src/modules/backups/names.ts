import { formatBackupTimestamp } from '../../utils/backup';
import { slugify } from '../../utils/slug';

/**
 * `YYYYMMDD-HHmm.tar.gz`, or `pre-restore-YYYYMMDD-HHmm.tar.gz` for the safety backup taken before
 * a restore; sorts by age (see backupTimestampOf), and cannot contain a path separator.
 */
const PRE_RESTORE_PREFIX = 'pre-restore-';
const REGULAR_ID_PATTERN = /^\d{8}-\d{4}\.tar\.gz$/;
const BACKUP_ID_PATTERN = /^(?:pre-restore-)?\d{8}-\d{4}\.tar\.gz$/;
const SERVER_KEY_LENGTH = 12;
const SERVER_KEY_PATTERN = /^[A-Za-z0-9]{12}$/;
const SERVER_CONTAINER_PREFIX = 'qube-server-';

/** `backup`: created by schedule or on request, subject to the retention; `pre-restore`: see BackupService.restore. */
export type BackupKind = 'backup' | 'pre-restore';

export const isBackupId = (value: string): boolean => BACKUP_ID_PATTERN.test(value);

export const backupKindOf = (id: string): BackupKind =>
  id.startsWith(PRE_RESTORE_PREFIX) ? 'pre-restore' : 'backup';

export const buildBackupId = (date: Date = new Date(), kind: BackupKind = 'backup'): string =>
  `${kind === 'pre-restore' ? PRE_RESTORE_PREFIX : ''}${formatBackupTimestamp(date)}.tar.gz`;

/** The part of the id that orders by age. */
export const backupTimestampOf = (id: string): string => id.replace(PRE_RESTORE_PREFIX, '');

/** Newest first, whatever the kind. */
export const compareNewestFirst = (a: string, b: string): number =>
  backupTimestampOf(b).localeCompare(backupTimestampOf(a)) || b.localeCompare(a);

export const isServerKey = (value: string): boolean => SERVER_KEY_PATTERN.test(value);

/** What a backup needs to know about a server; see toBackupTarget. */
export interface BackupTarget {
  containerId: string;
  /** Stable across settings changes (the container id is not): first 12 characters of the server id. */
  key: string;
  name: string;
  game: string;
  dataPath: string;
  running: boolean;
}

interface ContainerFacts {
  id: string;
  /** Docker name, with or without the leading slash. */
  containerName: string;
  labels: Record<string, string | undefined>;
  running: boolean;
}

/**
 * The server key: Qube names its containers `qube-server-<serverId>` and a settings change keeps
 * that id (the old container is renamed meanwhile). Containers named otherwise fall back to
 * their container id.
 */
export function serverKeyOf(containerName: string, containerId: string): string {
  const bare = containerName.replace(/^\//, '');
  const serverId = bare.startsWith(SERVER_CONTAINER_PREFIX)
    ? bare.slice(SERVER_CONTAINER_PREFIX.length)
    : containerId;
  return serverId.slice(0, SERVER_KEY_LENGTH);
}

/** The backup target of a Qube server container; null when it has no persistent data. */
export function toBackupTarget(container: ContainerFacts): BackupTarget | null {
  const dataPath = container.labels['qube.server.datapath'];
  if (!dataPath) return null;
  const name = container.labels['qube.server.name'] ?? container.containerName.replace(/^\//, '');
  return {
    containerId: container.id,
    key: serverKeyOf(container.containerName, container.id),
    name,
    game: container.labels['qube.server.game'] ?? '',
    dataPath,
    running: container.running,
  };
}

/** Folder name of a server's backups: readable name plus the key, which finds it again after a rename. */
export const buildServerDirName = (name: string, key: string): string => `${slugify(name)}-${key}`;

/**
 * The ids to delete so that only the newest `keep` regular backups remain. Unknown file names and
 * safety backups are never selected.
 */
export function selectBackupsToDelete(ids: string[], keep: number): string[] {
  return ids
    .filter((id) => REGULAR_ID_PATTERN.test(id))
    .sort(compareNewestFirst)
    .slice(Math.max(keep, 0));
}

/** All safety backups except the newest one (only the latest is kept). */
export function selectOldPreRestoreBackups(ids: string[]): string[] {
  return ids
    .filter((id) => isBackupId(id) && backupKindOf(id) === 'pre-restore')
    .sort(compareNewestFirst)
    .slice(1);
}
