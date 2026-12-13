import { describe, expect, test } from 'bun:test';
import {
  describeAutoStop,
  describeBackup,
  describeSchedule,
  draftFromSchedule,
  scheduleFromDraft,
  scheduleProblem,
  settingsFromValues,
  valuesFromSettings,
  type ScheduleDraft,
} from './automation';

const draft = (overrides: Partial<ScheduleDraft>): ScheduleDraft => ({
  frequency: 'daily',
  time: '04:00',
  weekday: 1,
  cron: '',
  ...overrides,
});

describe('draftFromSchedule', () => {
  test('erkennt die Voreinstellungen', () => {
    expect(draftFromSchedule(null).frequency).toBe('off');
    expect(draftFromSchedule('0 */6 * * *').frequency).toBe('every6h');
    expect(draftFromSchedule('0 */12 * * *').frequency).toBe('every12h');
    expect(draftFromSchedule('0 4 * * *')).toMatchObject({ frequency: 'daily', time: '04:00' });
    expect(draftFromSchedule('30 3 * * 1')).toMatchObject({
      frequency: 'weekly',
      time: '03:30',
      weekday: 1,
    });
  });

  test('tolerant gegenüber Leerraum und führenden Nullen', () => {
    expect(draftFromSchedule('  05  04 * *  * ')).toMatchObject({
      frequency: 'daily',
      time: '04:05',
    });
  });

  test('Wochentag 7 ist Sonntag', () => {
    expect(draftFromSchedule('0 12 * * 7')).toMatchObject({ frequency: 'weekly', weekday: 0 });
  });

  test('alles andere wird custom und behält den Text', () => {
    for (const cron of [
      '*/15 * * * *',
      '0 4 1 * *',
      '0 4 * 6 *',
      '0 4 * * 1-5',
      '0 25 * * *',
      '0 4 * *',
    ]) {
      expect(draftFromSchedule(cron)).toMatchObject({ frequency: 'custom', cron });
    }
  });
});

describe('scheduleFromDraft', () => {
  test('baut den Cron der Voreinstellung', () => {
    expect(scheduleFromDraft(draft({ frequency: 'off' }))).toBeNull();
    expect(scheduleFromDraft(draft({ frequency: 'every6h' }))).toBe('0 */6 * * *');
    expect(scheduleFromDraft(draft({ frequency: 'every12h' }))).toBe('0 */12 * * *');
    expect(scheduleFromDraft(draft({ time: '04:00' }))).toBe('0 4 * * *');
    expect(scheduleFromDraft(draft({ frequency: 'weekly', time: '03:30', weekday: 0 }))).toBe(
      '30 3 * * 0'
    );
    expect(scheduleFromDraft(draft({ frequency: 'custom', cron: ' */5 * * * * ' }))).toBe(
      '*/5 * * * *'
    );
  });

  test('Hin- und Rückrichtung ergeben dasselbe', () => {
    for (const cron of [
      null,
      '0 */6 * * *',
      '0 */12 * * *',
      '0 4 * * *',
      '30 3 * * 1',
      '15 23 * * 0',
      '*/7 * * * *',
    ]) {
      expect(scheduleFromDraft(draftFromSchedule(cron))).toBe(cron);
    }
  });
});

describe('scheduleProblem', () => {
  test('verlangt eine Uhrzeit bei daily und weekly', () => {
    expect(scheduleProblem(draft({ time: '' }))).not.toBeNull();
    expect(scheduleProblem(draft({ frequency: 'weekly', time: '' }))).not.toBeNull();
    expect(scheduleProblem(draft({ time: '04:00' }))).toBeNull();
  });

  test('verlangt 5 Felder bei custom', () => {
    expect(scheduleProblem(draft({ frequency: 'custom', cron: '' }))).not.toBeNull();
    expect(scheduleProblem(draft({ frequency: 'custom', cron: '* * * *' }))).not.toBeNull();
    expect(scheduleProblem(draft({ frequency: 'custom', cron: '*/5 * * * *' }))).toBeNull();
  });
});

describe('Beschreibungen', () => {
  test('describeSchedule', () => {
    expect(describeSchedule(null)).toBe('Off');
    expect(describeSchedule('0 */6 * * *')).toBe('Every 6 hours');
    expect(describeSchedule('0 4 * * *')).toBe('Daily at 04:00');
    expect(describeSchedule('30 3 * * 1')).toBe('Every Monday at 03:30');
    expect(describeSchedule('*/15 * * * *')).toBe('Cron */15 * * * *');
  });

  test('describeBackup', () => {
    expect(describeBackup({ schedule: '0 4 * * *', keep: 7 })).toBe('Daily at 04:00 · keep 7');
    expect(describeBackup({ schedule: null, keep: 7 })).toBe('Off');
  });

  test('describeAutoStop', () => {
    expect(describeAutoStop({ idleMinutes: 30 })).toBe('after 30 min without players');
    expect(describeAutoStop({ idleMinutes: 120 })).toBe('after 2 h without players');
    expect(describeAutoStop({ idleMinutes: 90 })).toBe('after 90 min without players');
    expect(describeAutoStop({ idleMinutes: null })).toBe('Off');
  });
});

describe('Formular', () => {
  const settings = {
    backup: { schedule: '0 4 * * *', keep: 7 },
    autoStop: { idleMinutes: 30 },
  };

  test('Einstellungen → Formular → Einstellungen', () => {
    const result = settingsFromValues(valuesFromSettings(settings), { autoStopSupported: true });
    expect(result.settings).toEqual(settings);
  });

  test('Auto-Stop aus, wenn der Schalter aus ist oder das Spiel keine Spielerliste hat', () => {
    const values = valuesFromSettings(settings);
    expect(
      settingsFromValues({ ...values, autoStopOn: false }, { autoStopSupported: true }).settings
        ?.autoStop
    ).toEqual({ idleMinutes: null });
    expect(settingsFromValues(values, { autoStopSupported: false }).settings?.autoStop).toEqual({
      idleMinutes: null,
    });
  });

  test('ein ausgeschalteter Auto-Stop wird beim Einschalten mit 30 Minuten vorbelegt', () => {
    const values = valuesFromSettings({ ...settings, autoStop: { idleMinutes: null } });
    expect(values).toMatchObject({ autoStopOn: false, idleMinutes: '30' });
  });

  test('meldet Fehler je Feld', () => {
    const values = valuesFromSettings(settings);
    const { errors } = settingsFromValues(
      { ...values, keep: '0', idleMinutes: '4', schedule: { ...values.schedule, time: '' } },
      { autoStopSupported: true }
    );
    expect(Object.keys(errors ?? {}).sort()).toEqual(['idleMinutes', 'keep', 'schedule']);
  });

  test('prüft keep und Minuten nur als ganze Zahlen im Bereich', () => {
    const values = valuesFromSettings(settings);
    for (const keep of ['', '1.5', 'abc', '101']) {
      expect(
        settingsFromValues({ ...values, keep }, { autoStopSupported: true }).errors?.keep
      ).toBeDefined();
    }
    // Minuten zählen nicht, wenn Auto-Stop aus ist
    expect(
      settingsFromValues(
        { ...values, autoStopOn: false, idleMinutes: '' },
        { autoStopSupported: true }
      ).errors
    ).toBeUndefined();
  });
});
