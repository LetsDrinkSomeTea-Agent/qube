import { describe, expect, test } from 'bun:test';
import { parseCron } from '../../utils/cron';
import { startMinuteScheduler } from './scheduler';

const at = (iso: string) => new Date(iso);

function setup(expression: string, task: () => Promise<void>) {
  return startMinuteScheduler(parseCron(expression), task);
}

describe('startMinuteScheduler', () => {
  test('runs the task once in a matching minute, however often it is checked', () => {
    let runs = 0;
    const scheduler = setup('30 4 * * *', async () => void runs++);
    scheduler.tick(at('2026-12-13T04:29:50'));
    scheduler.tick(at('2026-12-13T04:30:05'));
    scheduler.tick(at('2026-12-13T04:30:20'));
    scheduler.tick(at('2026-12-13T04:30:50'));
    scheduler.tick(at('2026-12-13T04:31:05'));
    scheduler.stop();
    expect(runs).toBe(1);
  });

  test('runs again on the next day', async () => {
    let runs = 0;
    const scheduler = setup('30 4 * * *', async () => void runs++);
    scheduler.tick(at('2026-12-13T04:30:05'));
    await new Promise((resolve) => setTimeout(resolve, 1));
    scheduler.tick(at('2026-12-14T04:30:05'));
    scheduler.stop();
    expect(runs).toBe(2);
  });

  test('a run that is still going is skipped, not stacked', async () => {
    let runs = 0;
    let finish: () => void = () => undefined;
    const scheduler = setup('* * * * *', () => {
      runs++;
      return new Promise<void>((resolve) => (finish = resolve));
    });
    scheduler.tick(at('2026-12-13T04:30:05'));
    scheduler.tick(at('2026-12-13T04:31:05'));
    expect(runs).toBe(1);
    finish();
    await Promise.resolve();
    await Promise.resolve();
    scheduler.tick(at('2026-12-13T04:32:05'));
    scheduler.stop();
    expect(runs).toBe(2);
  });

  test('a failing task does not stop the schedule', async () => {
    let runs = 0;
    const scheduler = setup('* * * * *', async () => {
      runs++;
      throw new Error('boom');
    });
    scheduler.tick(at('2026-12-13T04:30:05'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    scheduler.tick(at('2026-12-13T04:31:05'));
    scheduler.stop();
    expect(runs).toBe(2);
  });
});
