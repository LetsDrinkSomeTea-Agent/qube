import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyUpdate, readSetupFile, writeSetupFile } from './store';

let dir: string;
const NOW = new Date('2026-12-17T10:00:00.000Z');
const EARLIER = '2026-12-01T08:00:00.000Z';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'qube-setup-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('setup store', () => {
  test('no file: defaults', async () => {
    expect(await readSetupFile(dir)).toEqual({ reachability: null, completedAt: null });
  });

  test('write and read back, no temporary file left', async () => {
    const saved = { reachability: 'tunnel' as const, completedAt: EARLIER };
    await writeSetupFile(dir, saved);
    expect(await readSetupFile(dir)).toEqual(saved);
    expect(await readdir(dir)).toEqual(['setup.json']);
  });

  test('writing creates a missing folder', async () => {
    const nested = join(dir, 'a', 'b');
    await writeSetupFile(nested, { reachability: 'router', completedAt: null });
    expect((await readSetupFile(nested)).reachability).toBe('router');
  });

  test.each([
    'not json',
    '[]',
    '{"reachability":"vpn","completedAt":null}',
    '{"reachability":null}',
  ])('unusable file %s: defaults', async (content) => {
    await writeFile(join(dir, 'setup.json'), content);
    expect(await readSetupFile(dir)).toEqual({ reachability: null, completedAt: null });
  });
});

describe('applyUpdate', () => {
  const open = { reachability: null, completedAt: null };

  test('sets the reachability and keeps the rest', () => {
    expect(applyUpdate({ ...open, completedAt: EARLIER }, { reachability: 'router' }, NOW)).toEqual(
      {
        reachability: 'router',
        completedAt: EARLIER,
      }
    );
  });

  test('completed true sets the time once', () => {
    const done = applyUpdate(open, { completed: true }, NOW);
    expect(done.completedAt).toBe(NOW.toISOString());
    expect(
      applyUpdate({ ...open, completedAt: EARLIER }, { completed: true }, NOW).completedAt
    ).toBe(EARLIER);
  });

  test('completed false opens it again', () => {
    expect(
      applyUpdate({ ...open, completedAt: EARLIER }, { completed: false }, NOW).completedAt
    ).toBeNull();
  });

  test('empty update changes nothing', () => {
    const saved = { reachability: 'tunnel' as const, completedAt: EARLIER };
    expect(applyUpdate(saved, {}, NOW)).toEqual(saved);
  });
});
