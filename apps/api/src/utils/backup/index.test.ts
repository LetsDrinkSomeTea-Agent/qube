import { describe, expect, test } from 'bun:test';
import { buildBackupFileName } from '.';

describe('buildBackupFileName', () => {
  const date = new Date('2026-12-12T17:54:07Z');

  test('slugifies the server name and appends the timestamp', () => {
    expect(buildBackupFileName('Test MC', date)).toBe('test-mc-20261212-1754.tar');
  });

  test('strips unsafe characters', () => {
    expect(buildBackupFileName('../My "Server"!', date)).toBe('my-server-20261212-1754.tar');
  });

  test('falls back for names without usable characters', () => {
    expect(buildBackupFileName('!!!', date)).toBe('server-20261212-1754.tar');
  });
});
