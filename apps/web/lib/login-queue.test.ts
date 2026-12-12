import { describe, expect, test } from 'bun:test';
import { createLoginQueue, LoginQueueFullError } from './login-queue';

const options = {
  hotAfterFailures: 2,
  windowMs: 60_000,
  failureDelayMs: 1000,
  maxDelayMs: 4000,
  maxQueued: 3,
};

describe('createLoginQueue', () => {
  test('prüft nacheinander, nie parallel', async () => {
    const queue = createLoginQueue(options, async () => {});
    let running = 0;
    let maxRunning = 0;
    const check = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return false;
    };
    await Promise.all([queue.run(check), queue.run(check), queue.run(check)]);
    expect(maxRunning).toBe(1);
  });

  test('bremst erst ab der Schwelle, richtiges Passwort geht weiterhin durch', async () => {
    const delays: number[] = [];
    const queue = createLoginQueue(options, async (ms) => void delays.push(ms));
    await queue.run(async () => false);
    expect(delays).toEqual([]);
    await queue.run(async () => false);
    expect(delays).toEqual([1000]);
    expect(await queue.run(async () => true)).toBe(true);
    expect(delays).toEqual([1000]);
  });

  test('Bremse verdoppelt sich je Schwelle, mit Obergrenze', async () => {
    const delays: number[] = [];
    const queue = createLoginQueue(options, async (ms) => void delays.push(ms));
    for (let i = 0; i < 10; i++) await queue.run(async () => false);
    expect(delays).toEqual([1000, 1000, 2000, 2000, 4000, 4000, 4000, 4000, 4000]);
  });

  test('volle Warteschlange lehnt ab', async () => {
    const queue = createLoginQueue(options, async () => {});
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = () => gate.then(() => false);
    const pending = [queue.run(slow), queue.run(slow), queue.run(slow)];
    await expect(queue.run(slow)).rejects.toBeInstanceOf(LoginQueueFullError);
    release();
    await Promise.all(pending);
    expect(await queue.run(async () => true)).toBe(true);
  });
});
