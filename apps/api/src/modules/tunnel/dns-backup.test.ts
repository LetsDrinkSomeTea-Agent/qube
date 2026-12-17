import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importLegacyRecords, readBackup, writeBackup, type BackupEntry } from './dns-backup';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qube-backup-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const entry: BackupEntry = {
  zone: 'example.org',
  name: 'qube',
  values: ['198.51.100.1'],
  ttl: 3600,
};

describe('dns backup file', () => {
  test('no file: no entries', async () => {
    expect(await readBackup(dir)).toEqual([]);
  });

  test('written atomically (mode 0644, no leftovers) and read back', async () => {
    await writeBackup(dir, [entry, { zone: 'example.org', name: '*.qube', values: [] }]);
    expect(await readdir(dir)).toEqual(['dns-backup.json']);
    expect((await stat(join(dir, 'dns-backup.json'))).mode & 0o777).toBe(0o644);
    expect(await readBackup(dir)).toEqual([
      entry,
      { zone: 'example.org', name: '*.qube', values: [] },
    ]);
  });

  test('a broken file is an error, never "no entries"', async () => {
    for (const content of [
      '{nope',
      '{}',
      '[{"zone":"z","name":"n"}]',
      '[{"zone":"z","name":"n","values":[1]}]',
      '[{"zone":"z","name":"n","values":[],"ttl":"x"}]',
    ]) {
      await writeFile(join(dir, 'dns-backup.json'), content);
      await expect(readBackup(dir)).rejects.toThrow('is invalid');
    }
  });
});

describe('importLegacyRecords', () => {
  const legacy = [
    { name: 'qube', values: ['203.0.113.7'] },
    { name: '*.qube', values: [] },
  ];

  test('takes over the old backup with the configured zone and returns the records', async () => {
    const keys = await importLegacyRecords(dir, legacy, 'example.org');
    expect(keys).toEqual([
      { zone: 'example.org', name: 'qube' },
      { zone: 'example.org', name: '*.qube' },
    ]);
    expect(await readBackup(dir)).toEqual([
      { zone: 'example.org', name: 'qube', values: ['203.0.113.7'] },
      { zone: 'example.org', name: '*.qube', values: [] },
    ]);
  });

  test('is repeatable and never replaces an entry that already exists', async () => {
    await writeBackup(dir, [entry]);
    await importLegacyRecords(dir, [{ name: 'qube', values: ['203.0.113.7'] }], 'example.org');
    await importLegacyRecords(dir, legacy, 'example.org');
    const entries = await readBackup(dir);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual(entry);
  });

  test('without a configured zone the entries get an empty zone (kept, never restored blindly)', async () => {
    const [key] = await importLegacyRecords(dir, legacy, '');
    expect(key).toEqual({ zone: '', name: 'qube' });
  });
});
