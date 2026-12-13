// Automatik-Einstellungen eines Servers (Backup-Zeitplan, Auto-Stop): reiner Kern ohne React und I/O.
// Übersetzt zwischen dem Cron-Text der API und den Voreinstellungen des Formulars und beschreibt
// beides in Klartext.

/** Gleiche Form wie GET/PUT /container/:id/automation. */
export interface AutomationSettings {
  backup: { schedule: string | null; keep: number };
  autoStop: { idleMinutes: number | null };
}

/** Antwort von GET/PUT/DELETE /container/:id/automation. */
export interface AutomationInfo {
  settings: AutomationSettings;
  isDefault: boolean;
  defaults: AutomationSettings;
  autoStopSupported: boolean;
  idle: { since: string | null; stopsAt: string | null };
}

// Dieselben Grenzen wie in apps/api/src/modules/automation/model.ts; die API prüft sie erneut.
export const MIN_BACKUPS_KEPT = 1;
export const MAX_BACKUPS_KEPT = 100;
export const MIN_IDLE_MINUTES = 5;
export const MAX_IDLE_MINUTES = 1440;

export type Frequency = 'off' | 'every6h' | 'every12h' | 'daily' | 'weekly' | 'custom';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  off: 'Off',
  every6h: 'Every 6 hours',
  every12h: 'Every 12 hours',
  daily: 'Daily',
  weekly: 'Weekly',
  custom: 'Custom (cron)',
};

/** Wochentage in Anzeigereihenfolge; value wie im Cron (0 = Sonntag). */
export const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 0, label: 'Sunday' },
];

const CRON_FIELD_COUNT = 5;
const EVERY_6_HOURS = '0 */6 * * *';
const EVERY_12_HOURS = '0 */12 * * *';

/** Das Formular für den Backup-Zeitplan: eine Voreinstellung plus ihre Parameter. */
export interface ScheduleDraft {
  frequency: Frequency;
  /** „HH:MM“ (Wert eines time-Inputs); gilt für daily und weekly. */
  time: string;
  /** Cron-Wochentag, 0 = Sonntag; gilt für weekly. */
  weekday: number;
  /** Freitext; gilt für custom. */
  cron: string;
}

const DEFAULT_TIME = '04:00';
const DEFAULT_WEEKDAY = 1;

const pad = (value: number) => String(value).padStart(2, '0');

function parseTime(time: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

/** Der Cron-Text zum Formular; bei custom der getrimmte Freitext (die API prüft ihn). */
export function scheduleFromDraft(draft: ScheduleDraft): string | null {
  const time = parseTime(draft.time);
  switch (draft.frequency) {
    case 'off':
      return null;
    case 'every6h':
      return EVERY_6_HOURS;
    case 'every12h':
      return EVERY_12_HOURS;
    case 'daily':
      return `${time?.minute ?? 0} ${time?.hour ?? 0} * * *`;
    case 'weekly':
      return `${time?.minute ?? 0} ${time?.hour ?? 0} * * ${draft.weekday}`;
    case 'custom':
      return draft.cron.trim();
  }
}

/** Das Formular zu einem gespeicherten Cron-Text; was keine Voreinstellung ist, wird custom. */
export function draftFromSchedule(schedule: string | null): ScheduleDraft {
  const base = { time: DEFAULT_TIME, weekday: DEFAULT_WEEKDAY, cron: '' };
  if (schedule === null) return { ...base, frequency: 'off' };

  const fields = schedule.trim().split(/\s+/);
  const custom: ScheduleDraft = { ...base, frequency: 'custom', cron: schedule.trim() };
  if (fields.join(' ') === EVERY_6_HOURS) return { ...base, frequency: 'every6h' };
  if (fields.join(' ') === EVERY_12_HOURS) return { ...base, frequency: 'every12h' };

  const [minute = '', hour = '', dayOfMonth, month, dayOfWeek] = fields;
  const isNumber = (text: string) => /^\d{1,2}$/.test(text);
  const time =
    isNumber(minute) && isNumber(hour) ? `${pad(Number(hour))}:${pad(Number(minute))}` : '';
  if (
    fields.length !== CRON_FIELD_COUNT ||
    !parseTime(time) ||
    dayOfMonth !== '*' ||
    month !== '*'
  ) {
    return custom;
  }
  if (dayOfWeek === '*') return { ...base, frequency: 'daily', time };
  if (/^[0-7]$/.test(dayOfWeek ?? '')) {
    return { ...base, frequency: 'weekly', time, weekday: Number(dayOfWeek) % 7 };
  }
  return custom;
}

/** Warum das Formular nicht gespeichert werden kann; null, wenn es passt. */
export function scheduleProblem(draft: ScheduleDraft): string | null {
  if ((draft.frequency === 'daily' || draft.frequency === 'weekly') && !parseTime(draft.time)) {
    return 'Choose a time.';
  }
  if (draft.frequency === 'custom') {
    const fieldCount = draft.cron.trim().split(/\s+/).filter(Boolean).length;
    if (fieldCount !== CRON_FIELD_COUNT) {
      return 'A cron expression has 5 fields: minute hour day-of-month month day-of-week.';
    }
  }
  return null;
}

/** Der Zeitplan in Klartext, z. B. „Daily at 04:00“; Freitext-Cron bleibt roh. */
export function describeSchedule(schedule: string | null): string {
  const draft = draftFromSchedule(schedule);
  switch (draft.frequency) {
    case 'off':
      return 'Off';
    case 'every6h':
    case 'every12h':
      return FREQUENCY_LABELS[draft.frequency];
    case 'daily':
      return `Daily at ${draft.time}`;
    case 'weekly':
      return `Every ${WEEKDAYS.find((day) => day.value === draft.weekday)?.label} at ${draft.time}`;
    case 'custom':
      return `Cron ${draft.cron}`;
  }
}

/** „Daily at 04:00 · keep 7“; ohne Zeitplan nur „Off“. */
export function describeBackup({ schedule, keep }: AutomationSettings['backup']): string {
  return schedule === null ? 'Off' : `${describeSchedule(schedule)} · keep ${keep}`;
}

function formatMinutes(minutes: number): string {
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;
}

/** „after 30 min without players“ oder „Off“. */
export function describeAutoStop({ idleMinutes }: AutomationSettings['autoStop']): string {
  return idleMinutes === null ? 'Off' : `after ${formatMinutes(idleMinutes)} without players`;
}

/** Uhrzeit (lokale Zeit des Browsers) eines ISO-Zeitpunkts als „HH:MM“; leer bei ungültigem Wert. */
export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const DEFAULT_IDLE_MINUTES = 30;

/** Die Eingaben des Formulars (Texte, wie sie in den Feldern stehen). */
export interface AutomationFormValues {
  schedule: ScheduleDraft;
  keep: string;
  autoStopOn: boolean;
  idleMinutes: string;
}

export interface AutomationFormErrors {
  schedule?: string;
  keep?: string;
  idleMinutes?: string;
}

export function valuesFromSettings({ backup, autoStop }: AutomationSettings): AutomationFormValues {
  return {
    schedule: draftFromSchedule(backup.schedule),
    keep: String(backup.keep),
    autoStopOn: autoStop.idleMinutes !== null,
    idleMinutes: String(autoStop.idleMinutes ?? DEFAULT_IDLE_MINUTES),
  };
}

function integerInRange(text: string, min: number, max: number): number | null {
  const value = Number(text);
  return text.trim() !== '' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

/** Die Einstellungen zum Formular, oder die Fehler je Feld. Ohne Spielerliste bleibt Auto-Stop aus. */
export function settingsFromValues(
  values: AutomationFormValues,
  { autoStopSupported }: { autoStopSupported: boolean }
):
  | { settings: AutomationSettings; errors?: undefined }
  | { settings?: undefined; errors: AutomationFormErrors } {
  const keep = integerInRange(values.keep, MIN_BACKUPS_KEPT, MAX_BACKUPS_KEPT);
  const idleMinutes = integerInRange(values.idleMinutes, MIN_IDLE_MINUTES, MAX_IDLE_MINUTES);
  const wantsAutoStop = autoStopSupported && values.autoStopOn;

  const errors: AutomationFormErrors = {};
  const scheduleError = scheduleProblem(values.schedule);
  if (scheduleError) errors.schedule = scheduleError;
  if (keep === null)
    errors.keep = `Enter a whole number from ${MIN_BACKUPS_KEPT} to ${MAX_BACKUPS_KEPT}.`;
  if (wantsAutoStop && idleMinutes === null) {
    errors.idleMinutes = `Enter a whole number of minutes from ${MIN_IDLE_MINUTES} to ${MAX_IDLE_MINUTES}.`;
  }
  if (Object.keys(errors).length > 0 || keep === null) return { errors };

  return {
    settings: {
      backup: { schedule: scheduleFromDraft(values.schedule), keep },
      autoStop: { idleMinutes: wantsAutoStop ? idleMinutes : null },
    },
  };
}
