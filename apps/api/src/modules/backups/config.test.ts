import { describe, expect, test } from 'bun:test';
import { readBackupConfig } from './config';

describe('readBackupConfig', () => {
  test('defaults: daily at 04:00, keep 7, 512 MB uploads', () => {
    expect(readBackupConfig({})).toEqual({
      dir: './data/backups',
      schedule: '0 4 * * *',
      keep: 7,
      maxUploadBytes: 512 * 1024 * 1024,
    });
  });

  test('reads the environment', () => {
    const config = readBackupConfig({
      QUBE_BACKUP_DIR: '/backups',
      QUBE_BACKUP_SCHEDULE: '*/5 * * * *',
      QUBE_BACKUP_KEEP: '3',
      QUBE_MAX_UPLOAD_MB: '10',
    });
    expect(config).toEqual({
      dir: '/backups',
      schedule: '*/5 * * * *',
      keep: 3,
      maxUploadBytes: 10 * 1024 * 1024,
    });
  });

  test('off (any case) disables the schedule', () => {
    expect(readBackupConfig({ QUBE_BACKUP_SCHEDULE: 'OFF' }).schedule).toBeNull();
  });

  test('fails loudly on an invalid schedule or number', () => {
    expect(() => readBackupConfig({ QUBE_BACKUP_SCHEDULE: 'daily' })).toThrow(
      'QUBE_BACKUP_SCHEDULE'
    );
    expect(() => readBackupConfig({ QUBE_BACKUP_KEEP: '0' })).toThrow('QUBE_BACKUP_KEEP');
    expect(() => readBackupConfig({ QUBE_MAX_UPLOAD_MB: 'big' })).toThrow('QUBE_MAX_UPLOAD_MB');
  });
});
