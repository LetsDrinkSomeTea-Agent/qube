import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm, utimes, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import {
  InvalidBackupReference,
  deleteBackup,
  findBackupFile,
  listBackups,
  pruneBackups,
  pruneOldPreRestoreBackups,
  removeServerBackups,
  writeBackup,
} from './store';

const KEY = '92a01004fd07';
const server = { key: KEY, name: 'My Server' };
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'qube-backups-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const at = (iso: string) => new Date(iso);
const write = (iso: string, text = 'data') =>
  writeBackup(root, server, Readable.from([Buffer.from(text)]), at(iso));

describe('writeBackup and listBackups', () => {
  test('stores below <name>-<key>/<timestamp>.tar.gz and lists newest first', async () => {
    await write('2026-12-12T04:00:00Z', 'one');
    const second = await write('2026-12-13T04:00:00Z', 'three');
    expect(second).toMatchObject({ id: '20261213-0400.tar.gz', sizeBytes: 5 });
    expect(await readdir(root)).toEqual([`my-server-${KEY}`]);
    expect((await listBackups(root, KEY)).map((entry) => entry.id)).toEqual([
      '20261213-0400.tar.gz',
      '20261212-0400.tar.gz',
    ]);
  });

  test('finds the folder again after the server was renamed', async () => {
    await write('2026-12-12T04:00:00Z');
    await writeBackup(
      root,
      { key: KEY, name: 'Renamed' },
      Readable.from(['x']),
      at('2026-12-13T04:00:00Z')
    );
    expect(await readdir(root)).toEqual([`my-server-${KEY}`]);
    expect(await listBackups(root, KEY)).toHaveLength(2);
  });

  test('a failing source leaves no partial file', async () => {
    const broken = new Readable({ read: () => broken.destroy(new Error('stream broke')) });
    await expect(writeBackup(root, server, broken, at('2026-12-12T04:00:00Z'))).rejects.toThrow(
      'stream broke'
    );
    expect(await listBackups(root, KEY)).toEqual([]);
    expect(await readdir(join(root, `my-server-${KEY}`))).toEqual([]);
  });

  test('a server without backups lists nothing', async () => {
    expect(await listBackups(root, KEY)).toEqual([]);
    expect(await listBackups(join(root, 'missing'), KEY)).toEqual([]);
  });

  test('ignores other files in the folder and other servers', async () => {
    await write('2026-12-12T04:00:00Z');
    await writeFile(join(root, `my-server-${KEY}`, 'notes.txt'), 'x');
    await mkdir(join(root, 'other-aaaaaaaaaaaa'));
    expect(await listBackups(root, KEY)).toHaveLength(1);
    expect(await listBackups(root, 'aaaaaaaaaaaa')).toEqual([]);
  });

  test('reports the modification time as creation time', async () => {
    await write('2026-12-12T04:00:00Z');
    const path = (await findBackupFile(root, KEY, '20261212-0400.tar.gz'))!;
    await utimes(path, new Date('2026-12-12T04:00:05Z'), new Date('2026-12-12T04:00:05Z'));
    expect((await listBackups(root, KEY))[0]!.createdAt).toBe('2026-12-12T04:00:05.000Z');
  });
});

describe('references are validated', () => {
  test.each(['../etc/passwd', '..', '20261212-1754.tar', 'x/../20261212-1754.tar.gz'])(
    'rejects the backup id %p',
    async (id) => {
      await expect(findBackupFile(root, KEY, id)).rejects.toBeInstanceOf(InvalidBackupReference);
      await expect(deleteBackup(root, KEY, id)).rejects.toBeInstanceOf(InvalidBackupReference);
    }
  );

  test.each(['../..', 'abc', '92a01004fd07/..'])('rejects the server key %p', async (key) => {
    await expect(listBackups(root, key)).rejects.toBeInstanceOf(InvalidBackupReference);
  });
});

describe('safety backups before a restore', () => {
  const writePreRestore = (iso: string) =>
    writeBackup(root, server, Readable.from(['x']), at(iso), 'pre-restore');

  test('have their own name and kind, and sort by age among the others', async () => {
    await write('2026-12-12T04:00:00Z');
    const safety = await writePreRestore('2026-12-12T10:00:00Z');
    await write('2026-12-13T04:00:00Z');
    expect(safety).toMatchObject({ id: 'pre-restore-20261212-1000.tar.gz', kind: 'pre-restore' });
    expect((await listBackups(root, KEY)).map((entry) => [entry.id, entry.kind])).toEqual([
      ['20261213-0400.tar.gz', 'backup'],
      ['pre-restore-20261212-1000.tar.gz', 'pre-restore'],
      ['20261212-0400.tar.gz', 'backup'],
    ]);
  });

  test('are not touched by the retention', async () => {
    await writePreRestore('2026-12-01T10:00:00Z');
    await write('2026-12-12T04:00:00Z');
    await write('2026-12-13T04:00:00Z');
    expect(await pruneBackups(root, KEY, 1)).toEqual(['20261212-0400.tar.gz']);
    expect((await listBackups(root, KEY)).map((entry) => entry.id)).toEqual([
      '20261213-0400.tar.gz',
      'pre-restore-20261201-1000.tar.gz',
    ]);
  });

  test('only the newest one is kept by pruneOldPreRestoreBackups', async () => {
    await writePreRestore('2026-12-01T10:00:00Z');
    await writePreRestore('2026-12-05T10:00:00Z');
    await write('2026-12-12T04:00:00Z');
    expect(await pruneOldPreRestoreBackups(root, KEY)).toEqual([
      'pre-restore-20261201-1000.tar.gz',
    ]);
    expect((await listBackups(root, KEY)).map((entry) => entry.id)).toEqual([
      '20261212-0400.tar.gz',
      'pre-restore-20261205-1000.tar.gz',
    ]);
  });
});

describe('deleteBackup, pruneBackups, removeServerBackups', () => {
  test('deletes one backup; false when it does not exist', async () => {
    await write('2026-12-12T04:00:00Z');
    expect(await deleteBackup(root, KEY, '20261212-0400.tar.gz')).toBe(true);
    expect(await deleteBackup(root, KEY, '20261212-0400.tar.gz')).toBe(false);
  });

  test('prune keeps the newest and deletes the rest', async () => {
    for (const day of ['10', '11', '12', '13']) await write(`2026-12-${day}T04:00:00Z`);
    const deleted = await pruneBackups(root, KEY, 2);
    expect(deleted).toEqual(['20261211-0400.tar.gz', '20261210-0400.tar.gz']);
    expect((await listBackups(root, KEY)).map((entry) => entry.id)).toEqual([
      '20261213-0400.tar.gz',
      '20261212-0400.tar.gz',
    ]);
  });

  test('removeServerBackups deletes the folder and only that one', async () => {
    await write('2026-12-12T04:00:00Z');
    await writeBackup(root, { key: 'bbbbbbbbbbbb', name: 'B' }, Readable.from(['x']));
    await removeServerBackups(root, KEY);
    expect(await readdir(root)).toEqual(['b-bbbbbbbbbbbb']);
    await removeServerBackups(root, KEY); // nothing left: no error
  });
});
