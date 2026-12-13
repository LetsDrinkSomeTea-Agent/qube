import { describe, expect, test } from 'bun:test';
import { readAutomationDefaults } from './config';

describe('readAutomationDefaults', () => {
  test('takes the backup settings of the environment; the auto-stop is off', () => {
    expect(readAutomationDefaults({})).toEqual({
      backup: { schedule: '0 4 * * *', keep: 7 },
      autoStop: { idleMinutes: null },
    });
    expect(
      readAutomationDefaults({ QUBE_BACKUP_SCHEDULE: 'off', QUBE_BACKUP_KEEP: '3' }).backup
    ).toEqual({ schedule: null, keep: 3 });
  });

  test('QUBE_AUTO_STOP_MINUTES sets the default idle time; empty and off switch it off', () => {
    const idle = (value: string) =>
      readAutomationDefaults({ QUBE_AUTO_STOP_MINUTES: value }).autoStop.idleMinutes;
    expect(idle('30')).toBe(30);
    expect(idle('')).toBeNull();
    expect(idle('OFF')).toBeNull();
  });

  test('rejects values outside 5..1440 and non-numbers, naming the variable', () => {
    for (const bad of ['4', '1441', '1.5', 'soon', '-10']) {
      expect(() => readAutomationDefaults({ QUBE_AUTO_STOP_MINUTES: bad })).toThrow(
        'QUBE_AUTO_STOP_MINUTES'
      );
    }
  });
});
