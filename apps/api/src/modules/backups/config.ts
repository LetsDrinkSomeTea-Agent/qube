import { parseCron } from '../../utils/cron';
import type { CronSchedule } from '../../utils/cron';

const DEFAULT_DIR = './data/backups';
const DEFAULT_SCHEDULE = '0 4 * * *';
const DEFAULT_KEEP = 7;
// Elysia hält multipart-Uploads komplett im Speicher – Default klein halten.
const DEFAULT_MAX_UPLOAD_MB = 512;
const BYTES_PER_MB = 1024 * 1024;
const SCHEDULE_OFF = 'off';

type Env = Record<string, string | undefined>;

export interface BackupConfig {
  /** Where the backups are stored (a mounted volume in the container, see docker-compose.yml). */
  dir: string;
  /** The cron expression as configured; null = no scheduled backups. */
  schedule: string | null;
  /** Newest backups kept per server. */
  keep: number;
  maxUploadBytes: number;
}

function readPositiveInteger(env: Env, name: string, fallback: number): number {
  const text = env[name];
  if (text === undefined || text === '') return fallback;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

/** Reads and validates the backup settings; throws with the variable name on a bad value. */
export function readBackupConfig(env: Env = process.env): BackupConfig {
  const configured = env.QUBE_BACKUP_SCHEDULE?.trim() || DEFAULT_SCHEDULE;
  const schedule = configured.toLowerCase() === SCHEDULE_OFF ? null : configured;
  if (schedule) {
    try {
      parseCron(schedule);
    } catch (error) {
      throw new Error(`QUBE_BACKUP_SCHEDULE: ${(error as Error).message}`);
    }
  }
  return {
    dir: env.QUBE_BACKUP_DIR || DEFAULT_DIR,
    schedule,
    keep: readPositiveInteger(env, 'QUBE_BACKUP_KEEP', DEFAULT_KEEP),
    maxUploadBytes:
      readPositiveInteger(env, 'QUBE_MAX_UPLOAD_MB', DEFAULT_MAX_UPLOAD_MB) * BYTES_PER_MB,
  };
}

/** The parsed schedule, or null when scheduled backups are off. */
export function readBackupSchedule(config: BackupConfig): CronSchedule | null {
  return config.schedule ? parseCron(config.schedule) : null;
}
