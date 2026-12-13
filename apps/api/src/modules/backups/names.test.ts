import { describe, expect, test } from 'bun:test';
import {
  backupKindOf,
  buildBackupId,
  buildServerDirName,
  isBackupId,
  isServerKey,
  selectBackupsToDelete,
  selectOldPreRestoreBackups,
  serverKeyOf,
  toBackupTarget,
} from './names';

describe('backup ids', () => {
  test('builds the id from the UTC time', () => {
    expect(buildBackupId(new Date('2026-12-12T17:54:07Z'))).toBe('20261212-1754.tar.gz');
  });

  test('builds and recognises the id of a safety backup', () => {
    const id = buildBackupId(new Date('2026-12-12T17:54:07Z'), 'pre-restore');
    expect(id).toBe('pre-restore-20261212-1754.tar.gz');
    expect(isBackupId(id)).toBe(true);
    expect(backupKindOf(id)).toBe('pre-restore');
    expect(backupKindOf('20261212-1754.tar.gz')).toBe('backup');
  });

  test.each(['20261212-1754.tar.gz', '19990101-0000.tar.gz'])('accepts %p', (id) => {
    expect(isBackupId(id)).toBe(true);
  });

  test.each([
    '../20261212-1754.tar.gz',
    '..',
    '20261212-1754.tar.gz/../../etc',
    'a/20261212-1754.tar.gz',
    '20261212-1754.tar',
    '20261212-1754.tar.gz\n',
    '/etc/passwd',
    '',
    '2026-12-12.tar.gz',
    'pre-restore-../20261212-1754.tar.gz',
    'pre-restore-pre-restore-20261212-1754.tar.gz',
  ])('rejects %p', (id) => {
    expect(isBackupId(id)).toBe(false);
  });
});

describe('selectBackupsToDelete', () => {
  const ids = [
    '20261210-0400.tar.gz',
    '20261212-0400.tar.gz',
    '20261211-0400.tar.gz',
    '20261213-0400.tar.gz',
  ];

  test('keeps the newest ones, whatever the input order', () => {
    expect(selectBackupsToDelete(ids, 2)).toEqual(['20261211-0400.tar.gz', '20261210-0400.tar.gz']);
  });

  test('deletes nothing while there are not more than keep', () => {
    expect(selectBackupsToDelete(ids, 4)).toEqual([]);
    expect(selectBackupsToDelete(ids, 10)).toEqual([]);
  });

  test('never selects files that are not backups', () => {
    expect(selectBackupsToDelete(['notes.txt', '.tmp-1', ...ids], 4)).toEqual([]);
  });

  test('never selects safety backups, and only keeps the newest of those', () => {
    const safety = ['pre-restore-20261201-0400.tar.gz', 'pre-restore-20261205-0400.tar.gz'];
    expect(selectBackupsToDelete([...safety, ...ids], 10)).toEqual([]);
    expect(selectOldPreRestoreBackups([...ids, ...safety])).toEqual([
      'pre-restore-20261201-0400.tar.gz',
    ]);
  });

  test('does not change its input', () => {
    const copy = [...ids];
    selectBackupsToDelete(ids, 1);
    expect(ids).toEqual(copy);
  });
});

describe('server key', () => {
  test('is the first 12 characters of the server id from the container name', () => {
    expect(serverKeyOf('/qube-server-92a01004fd07af2c', 'f'.repeat(64))).toBe('92a01004fd07');
  });

  test('stays the same while the old container is renamed during a settings change', () => {
    expect(serverKeyOf('qube-server-92a01004fd07af2c-replaced', 'abc')).toBe('92a01004fd07');
  });

  test('falls back to the container id for other names', () => {
    expect(serverKeyOf('/something', '0123456789abcdef0123')).toBe('0123456789ab');
  });

  test('validates keys', () => {
    expect(isServerKey('92a01004fd07')).toBe(true);
    expect(isServerKey('../92a01004fd')).toBe(false);
    expect(isServerKey('92a01004fd0')).toBe(false);
  });
});

describe('toBackupTarget', () => {
  const base = {
    id: 'c'.repeat(64),
    containerName: '/qube-server-92a01004fd07af2c',
    running: true,
  };

  test('describes a server with data', () => {
    const labels = {
      'qube.server.datapath': '/data',
      'qube.server.name': 'My Server',
      'qube.server.game': 'terraria',
    };
    expect(toBackupTarget({ ...base, labels })).toEqual({
      containerId: base.id,
      key: '92a01004fd07',
      name: 'My Server',
      game: 'terraria',
      dataPath: '/data',
      running: true,
    });
  });

  test('a server without a data path has nothing to back up', () => {
    expect(toBackupTarget({ ...base, labels: { 'qube.server': 'true' } })).toBeNull();
  });
});

test('server folder names carry the readable name and the key', () => {
  expect(buildServerDirName('Mein Büro-Server!', '92a01004fd07')).toBe(
    'mein-buero-server-92a01004fd07'
  );
});
