import { describe, expect, test } from 'bun:test';
import { describeBackupPolicy } from './backups';

describe('describeBackupPolicy', () => {
  test('nennt Zeitplan und Aufbewahrung', () => {
    expect(describeBackupPolicy({ schedule: '0 4 * * *', keep: 7 })).toBe(
      'Automatic backups: 0 4 * * * (server time), the newest 7 per server are kept.'
    );
  });

  test('sagt, wenn der Zeitplan aus ist', () => {
    expect(describeBackupPolicy({ schedule: null, keep: 7 })).toContain('off');
  });

  test('ohne Angaben der API', () => {
    expect(describeBackupPolicy(undefined)).toContain('not known');
  });
});
