import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { listBackups, pruneBackups, removeServerBackups, writeBackup } from '../backups/store';
import type { AutomationModel } from './model';
import { deleteAutomation, readAutomation, writeAutomation } from './store';

const KEY = '92a01004fd07';
const settings: AutomationModel.automation = {
  backup: { schedule: '*/30 * * * *', keep: 3 },
  autoStop: { idleMinutes: 15 },
};
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'qube-automation-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

const fileOf = (key = KEY) => join(root, '.automation', `${key}.json`);

describe('automation store', () => {
  test('nothing saved: null', async () => {
    expect(await readAutomation(root, KEY)).toBeNull();
  });

  test('writes and reads back, replacing earlier settings, without leftovers', async () => {
    await writeAutomation(root, KEY, settings);
    const changed = { ...settings, autoStop: { idleMinutes: null } };
    await writeAutomation(root, KEY, changed);
    expect(await readAutomation(root, KEY)).toEqual(changed);
    expect(await readdir(join(root, '.automation'))).toEqual([`${KEY}.json`]);
  });

  test('a broken file reads as nothing saved', async () => {
    await mkdir(join(root, '.automation'));
    for (const content of ['{not json', '{"backup":{"schedule":"x y","keep":7}}', '[]']) {
      await writeFile(fileOf(), content);
      expect(await readAutomation(root, KEY)).toBeNull();
    }
  });

  test('delete removes the file and tolerates a missing one', async () => {
    await writeAutomation(root, KEY, settings);
    await deleteAutomation(root, KEY);
    expect(await readAutomation(root, KEY)).toBeNull();
    await deleteAutomation(root, KEY);
  });

  test('refuses keys that are not server keys (no path traversal)', async () => {
    await expect(readAutomation(root, '../etc')).rejects.toThrow('not a server key');
    await expect(writeAutomation(root, '../etc', settings)).rejects.toThrow('not a server key');
  });

  test('does not disturb listing, pruning and removing the backups', async () => {
    const server = { key: KEY, name: 'My Server' };
    for (const day of ['11', '12', '13']) {
      await writeBackup(
        root,
        server,
        Readable.from([Buffer.from('x')]),
        new Date(`2026-12-${day}T04:00:00Z`)
      );
    }
    await writeAutomation(root, KEY, settings);
    expect(await listBackups(root, KEY)).toHaveLength(3);
    expect(await pruneBackups(root, KEY, 1)).toHaveLength(2);
    await removeServerBackups(root, KEY);
    expect(await readAutomation(root, KEY)).toEqual(settings);
  });
});
