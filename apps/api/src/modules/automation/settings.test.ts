import { describe, expect, test } from 'bun:test';
import type { AutomationModel } from './model';
import { findProblem, parseAutomation, withoutUnsupported } from './settings';

const valid: AutomationModel.automation = {
  backup: { schedule: '0 4 * * *', keep: 7 },
  autoStop: { idleMinutes: 30 },
};
const withPlayers = { supportsPlayers: true };
const withoutPlayers = { supportsPlayers: false };

describe('findProblem', () => {
  test('accepts valid settings, with and without schedule', () => {
    expect(findProblem(valid, withPlayers)).toBeNull();
    expect(findProblem({ ...valid, backup: { schedule: null, keep: 1 } }, withPlayers)).toBeNull();
  });

  test('explains an invalid cron expression', () => {
    const problem = findProblem(
      { ...valid, backup: { schedule: '99 * * * *', keep: 7 } },
      withPlayers
    );
    expect(problem).toStartWith('Invalid backup schedule: ');
    expect(problem!.length).toBeGreaterThan('Invalid backup schedule: '.length);
  });

  test('rejects auto-stop for a game without player list, but allows it to be off', () => {
    expect(findProblem(valid, withoutPlayers)).toContain('player list');
    expect(findProblem({ ...valid, autoStop: { idleMinutes: null } }, withoutPlayers)).toBeNull();
  });
});

describe('parseAutomation', () => {
  test('returns valid settings', () => {
    expect(parseAutomation(valid)).toEqual(valid);
  });

  test('rejects wrong shapes, out-of-range values and bad cron', () => {
    const bad: unknown[] = [
      null,
      'text',
      {},
      { ...valid, backup: { schedule: '0 4 * * *', keep: 0 } },
      { ...valid, backup: { schedule: '0 4 * * *', keep: 101 } },
      { ...valid, backup: { schedule: '0 4 * * *', keep: 1.5 } },
      { ...valid, autoStop: { idleMinutes: 4 } },
      { ...valid, autoStop: { idleMinutes: 1441 } },
      { ...valid, backup: { schedule: 'nonsense', keep: 7 } },
    ];
    for (const value of bad) expect(parseAutomation(value)).toBeNull();
  });
});

describe('withoutUnsupported', () => {
  test('switches the auto-stop off for a game without player list only', () => {
    expect(withoutUnsupported(valid, withoutPlayers).autoStop.idleMinutes).toBeNull();
    expect(withoutUnsupported(valid, withPlayers)).toEqual(valid);
  });
});
