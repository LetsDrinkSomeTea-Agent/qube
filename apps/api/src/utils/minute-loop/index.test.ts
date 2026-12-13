import { describe, expect, test } from 'bun:test';
import { startMinuteLoop } from '.';

const at = (iso: string) => new Date(iso);
const settle = () => new Promise((resolve) => setTimeout(resolve, 1));

describe('startMinuteLoop', () => {
  test('runs the task once per minute, however often it is checked', async () => {
    let runs = 0;
    const loop = startMinuteLoop('Test', async () => void runs++);
    loop.tick(at('2026-12-13T04:29:50'));
    await settle();
    loop.tick(at('2026-12-13T04:30:05'));
    loop.tick(at('2026-12-13T04:30:20'));
    loop.tick(at('2026-12-13T04:30:50'));
    loop.stop();
    expect(runs).toBe(2);
  });

  test('hands the minute of the tick to the task', () => {
    const seen: Date[][] = [];
    const loop = startMinuteLoop('Test', async (minutes) => void seen.push(minutes));
    loop.tick(at('2026-12-13T04:30:05'));
    loop.stop();
    expect(seen).toEqual([[at('2026-12-13T04:30:00')]]);
  });

  test('minutes that went by during a long run are handed to the next run', async () => {
    const seen: string[][] = [];
    let finish: () => void = () => undefined;
    const loop = startMinuteLoop('Test', (minutes) => {
      seen.push(minutes.map((minute) => minute.toTimeString().slice(0, 5)));
      return new Promise<void>((resolve) => (finish = resolve));
    });
    loop.tick(at('2026-12-13T04:00:05'));
    loop.tick(at('2026-12-13T04:01:05'));
    loop.tick(at('2026-12-13T04:03:05'));
    expect(seen).toEqual([['04:00']]);
    finish();
    await settle();
    loop.tick(at('2026-12-13T04:03:35'));
    loop.tick(at('2026-12-13T04:04:05'));
    expect(seen).toEqual([['04:00'], ['04:01', '04:02', '04:03']]);
    finish();
    await settle();
    loop.tick(at('2026-12-13T04:04:20'));
    loop.stop();
    expect(seen).toEqual([['04:00'], ['04:01', '04:02', '04:03'], ['04:04']]);
  });

  test('catches up at most an hour', async () => {
    const seen: Date[][] = [];
    const loop = startMinuteLoop('Test', async (minutes) => void seen.push(minutes));
    loop.tick(at('2026-12-13T04:00:05'));
    await settle();
    loop.tick(at('2026-12-13T07:00:05'));
    loop.stop();
    expect(seen[1]!).toHaveLength(60);
    expect(seen[1]![0]).toEqual(at('2026-12-13T06:01:00'));
    expect(seen[1]![59]).toEqual(at('2026-12-13T07:00:00'));
  });

  test('a failing task does not stop the loop', async () => {
    let runs = 0;
    const loop = startMinuteLoop('Test', async () => {
      runs++;
      throw new Error('boom');
    });
    loop.tick(at('2026-12-13T04:30:05'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    loop.tick(at('2026-12-13T04:31:05'));
    loop.stop();
    expect(runs).toBe(2);
  });

  test('a task that throws synchronously does not block the loop either', async () => {
    let runs = 0;
    const loop = startMinuteLoop('Test', () => {
      runs++;
      throw new Error('boom');
    });
    loop.tick(at('2026-12-13T04:30:05'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    loop.tick(at('2026-12-13T04:31:05'));
    loop.stop();
    expect(runs).toBe(2);
  });
});
