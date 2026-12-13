// Anzeige der Backup-Einstellungen: reiner Kern ohne React und I/O.

import type { SystemInfo } from '@/types/monitoring';

export type BackupPolicy = SystemInfo['backups'];

/** Ein Satz zum Zeitplan, z. B. „Automatic backups: 0 4 * * * (server time), the newest 7 are kept.“ */
export function describeBackupPolicy(policy: BackupPolicy | undefined): string {
  if (!policy) return 'The backup schedule is not known.';
  if (!policy.schedule) {
    return 'Automatic backups are off. Create backups manually or set QUBE_BACKUP_SCHEDULE.';
  }
  return `Automatic backups: ${policy.schedule} (server time), the newest ${policy.keep} per server are kept.`;
}
