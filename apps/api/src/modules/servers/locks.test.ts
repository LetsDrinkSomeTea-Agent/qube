import { describe, expect, test } from 'bun:test';
import { isServerLocked, tryLockServer, withServerLock } from './locks';

describe('server locks', () => {
  test('a second lock on the same server is refused until the first is released', () => {
    const release = tryLockServer('aaaaaaaaaaaa');
    expect(release).not.toBeNull();
    expect(isServerLocked('aaaaaaaaaaaa')).toBe(true);
    expect(tryLockServer('aaaaaaaaaaaa')).toBeNull();
    release!();
    expect(isServerLocked('aaaaaaaaaaaa')).toBe(false);
    const again = tryLockServer('aaaaaaaaaaaa');
    expect(again).not.toBeNull();
    again!();
  });

  test('servers do not block each other', () => {
    const first = tryLockServer('bbbbbbbbbbbb');
    const second = tryLockServer('cccccccccccc');
    expect(second).not.toBeNull();
    first!();
    second!();
  });

  test('withServerLock answers 409 while the lock is held, even by a settings-style holder', async () => {
    const release = tryLockServer('dddddddddddd')!;
    await expect(withServerLock('dddddddddddd', async () => 'x')).rejects.toMatchObject({
      code: 409,
    });
    release();
    expect(await withServerLock('dddddddddddd', async () => 'x')).toBe('x');
  });

  test('releases the lock when the task fails', async () => {
    await expect(
      withServerLock('eeeeeeeeeeee', async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(isServerLocked('eeeeeeeeeeee')).toBe(false);
  });
});
