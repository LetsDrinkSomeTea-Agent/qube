import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeConnectionCode } from '../../utils/tunnel/code';
import {
  getSavedTunnel,
  loadSavedTunnel,
  readConfigDir,
  removeSavedTunnel,
  saveTunnel,
  type SavedTunnel,
} from './store';

const code = encodeConnectionCode({
  endpoint: 'vps.example.org:25100',
  peerPublicKey: `${'A'.repeat(43)}=`,
  privateKey: `${'B'.repeat(43)}=`,
  portRange: '25000-25099',
});
const saved: SavedTunnel = {
  code,
  gameHost: 'play.example.org',
  dnsRecord: 'play',
  managedRecords: [
    { zone: 'example.org', name: 'qube' },
    { zone: 'example.org', name: '*.qube' },
  ],
  savedAt: '2026-12-17T10:00:00.000Z',
};
let dir: string;
const file = () => join(dir, 'tunnel.json');

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qube-tunnel-'));
});
afterEach(async () => {
  await removeSavedTunnel(dir);
  await rm(dir, { recursive: true, force: true });
});

describe('tunnel store', () => {
  test('nothing saved: off', async () => {
    expect(await loadSavedTunnel(dir)).toBeNull();
    expect(getSavedTunnel()).toBeNull();
  });

  test('saves with mode 0600, decodes the code, and a restart reads it back', async () => {
    const active = await saveTunnel(dir, saved);
    expect(active.connection.host).toBe('vps.example.org');
    expect(getSavedTunnel()).toEqual(active);
    expect((await stat(file())).mode & 0o777).toBe(0o600);
    expect(JSON.parse(await readFile(file(), 'utf8'))).toEqual(saved);

    await writeFile(file(), JSON.stringify(saved));
    expect(await loadSavedTunnel(dir)).toEqual({ ...saved, connection: active.connection });
  });

  test('replaces atomically without leftovers', async () => {
    await saveTunnel(dir, saved);
    await saveTunnel(dir, { ...saved, gameHost: null, dnsRecord: null, managedRecords: [] });
    expect(await readdir(dir)).toEqual(['tunnel.json']);
    expect(getSavedTunnel()?.gameHost).toBeNull();
  });

  test('a bad code is refused and leaves file and state alone', async () => {
    await saveTunnel(dir, saved);
    await expect(saveTunnel(dir, { ...saved, code: 'qt1_nope' })).rejects.toThrow();
    expect(getSavedTunnel()?.code).toBe(code);
    expect(JSON.parse(await readFile(file(), 'utf8')).code).toBe(code);
  });

  test('a file without managedRecords (older version) reads as none', async () => {
    const { managedRecords: _omitted, ...older } = saved;
    await writeFile(file(), JSON.stringify(older));
    expect((await loadSavedTunnel(dir))?.managedRecords).toEqual([]);
  });

  describe('old backup in previousRecords', () => {
    const old = { ...saved, managedRecords: undefined, previousRecords: legacy() };
    function legacy() {
      return [
        { name: 'qube', values: ['203.0.113.7'] },
        { name: '*.qube', values: [] },
      ];
    }

    test('is handed to the migration, which makes the records managed; the file loses it', async () => {
      await writeFile(file(), JSON.stringify(old));
      const keys = [{ zone: 'example.org', name: 'qube' }];
      let received: unknown;
      const tunnel = await loadSavedTunnel(dir, async (records) => {
        received = records;
        return keys;
      });
      expect(received).toEqual(legacy());
      expect(tunnel?.managedRecords).toEqual(keys);
      const onDisk = JSON.parse(await readFile(file(), 'utf8'));
      expect(onDisk.previousRecords).toBeUndefined();
      expect(onDisk.managedRecords).toEqual(keys);
      expect((await stat(file())).mode & 0o777).toBe(0o600);
    });

    test('a failing migration keeps the file as it is and fails the startup', async () => {
      await writeFile(file(), JSON.stringify(old));
      await expect(
        loadSavedTunnel(dir, async () => {
          throw new Error('disk full');
        })
      ).rejects.toThrow('disk full');
      expect(JSON.parse(await readFile(file(), 'utf8')).previousRecords).toEqual(legacy());
    });

    test('a file without it does not call the migration', async () => {
      await writeFile(file(), JSON.stringify(saved));
      await loadSavedTunnel(dir, async () => {
        throw new Error('must not run');
      });
    });
  });

  test('a broken file counts as not configured', async () => {
    for (const content of [
      '{not json',
      '[]',
      '{"code":1}',
      JSON.stringify({ ...saved, code: 'x' }),
      JSON.stringify({ ...saved, previousRecords: [{ name: 'a', values: [1] }] }),
      JSON.stringify({ ...saved, previousRecords: 'qube' }),
      JSON.stringify({ ...saved, managedRecords: [{ name: 'a' }] }),
      JSON.stringify({ ...saved, managedRecords: 'qube' }),
    ]) {
      await writeFile(file(), content);
      expect(await loadSavedTunnel(dir)).toBeNull();
      expect(getSavedTunnel()).toBeNull();
    }
  });

  test('removing deletes the file and tolerates a missing one', async () => {
    await saveTunnel(dir, saved);
    await removeSavedTunnel(dir);
    expect(getSavedTunnel()).toBeNull();
    expect(await readdir(dir)).toEqual([]);
    await removeSavedTunnel(dir);
  });

  test('config dir from the environment', () => {
    expect(readConfigDir({})).toBe('./data/config');
    expect(readConfigDir({ QUBE_CONFIG_DIR: '/config' })).toBe('/config');
  });
});
