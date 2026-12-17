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
  previousRecords: [
    { name: 'qube', values: ['203.0.113.7'] },
    { name: '*.qube', values: [] },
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
    await saveTunnel(dir, { ...saved, gameHost: null, dnsRecord: null, previousRecords: [] });
    expect(await readdir(dir)).toEqual(['tunnel.json']);
    expect(getSavedTunnel()?.gameHost).toBeNull();
  });

  test('a bad code is refused and leaves file and state alone', async () => {
    await saveTunnel(dir, saved);
    await expect(saveTunnel(dir, { ...saved, code: 'qt1_nope' })).rejects.toThrow();
    expect(getSavedTunnel()?.code).toBe(code);
    expect(JSON.parse(await readFile(file(), 'utf8')).code).toBe(code);
  });

  test('a file without previousRecords (older version) reads as none', async () => {
    const { previousRecords: _omitted, ...older } = saved;
    await writeFile(file(), JSON.stringify(older));
    expect((await loadSavedTunnel(dir))?.previousRecords).toEqual([]);
  });

  test('a broken file counts as not configured', async () => {
    for (const content of [
      '{not json',
      '[]',
      '{"code":1}',
      JSON.stringify({ ...saved, code: 'x' }),
      JSON.stringify({ ...saved, previousRecords: [{ name: 'a', values: [1] }] }),
      JSON.stringify({ ...saved, previousRecords: 'qube' }),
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
