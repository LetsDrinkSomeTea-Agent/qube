/** A parsed 5-field cron expression: the allowed values of each field. */
export interface CronSchedule {
  minutes: ReadonlySet<number>;
  hours: ReadonlySet<number>;
  daysOfMonth: ReadonlySet<number>;
  months: ReadonlySet<number>;
  /** 0 = Sunday (7 is read as Sunday, too). */
  daysOfWeek: ReadonlySet<number>;
  /**
   * Day of month and day of week are both restricted: either one may match (like Vixie cron). A
   * field counts as unrestricted when it starts with `*`, also with a step (`*` plus `/2`).
   */
  eitherDay: boolean;
}

interface FieldRange {
  name: string;
  min: number;
  max: number;
}

const FIELDS: FieldRange[] = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12 },
  { name: 'day of week', min: 0, max: 7 },
];

function parseNumber(text: string, field: FieldRange): number {
  if (!/^\d+$/.test(text)) throw new Error(`${field.name}: '${text}' is not a number`);
  const value = Number(text);
  if (value < field.min || value > field.max) {
    throw new Error(`${field.name}: ${value} is outside ${field.min}-${field.max}`);
  }
  return value;
}

/** One list item: `*`, `a`, `a-b`, each optionally with `/step`. */
function parseItem(item: string, field: FieldRange): number[] {
  const [rangePart = '', stepPart, ...rest] = item.split('/');
  if (rest.length > 0) throw new Error(`${field.name}: invalid '${item}'`);
  const step = stepPart === undefined ? 1 : parseNumber(stepPart, { ...field, min: 1 });

  let from: number;
  let to: number;
  if (rangePart === '*') {
    [from, to] = [field.min, field.max];
  } else {
    const [start = '', end, ...extra] = rangePart.split('-');
    if (extra.length > 0) throw new Error(`${field.name}: invalid '${item}'`);
    from = parseNumber(start, field);
    // `a/n` means "from a to the end", `a` alone only a
    to = end !== undefined ? parseNumber(end, field) : stepPart === undefined ? from : field.max;
  }
  if (from > to) throw new Error(`${field.name}: range '${item}' is backwards`);

  const values: number[] = [];
  for (let value = from; value <= to; value += step) values.push(value);
  return values;
}

function parseField(text: string, field: FieldRange): Set<number> {
  const values = text.split(',').flatMap((item) => parseItem(item, field));
  return new Set(values);
}

/** Parses `minute hour day-of-month month day-of-week` (numbers, `*`, lists, ranges, steps). */
export function parseCron(expression: string): CronSchedule {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== FIELDS.length) {
    throw new Error(`cron expression needs ${FIELDS.length} fields, got ${parts.length}`);
  }
  const [minutes, hours, daysOfMonth, months, rawDaysOfWeek] = parts.map((part, index) =>
    parseField(part, FIELDS[index]!)
  ) as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];

  const daysOfWeek = new Set([...rawDaysOfWeek].map((day) => day % 7));
  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    eitherDay: !parts[2]!.startsWith('*') && !parts[4]!.startsWith('*'),
  };
}

/** Whether the schedule fires in the minute of `date` (local time of the process). */
export function matchesCron(schedule: CronSchedule, date: Date): boolean {
  if (
    !schedule.minutes.has(date.getMinutes()) ||
    !schedule.hours.has(date.getHours()) ||
    !schedule.months.has(date.getMonth() + 1)
  ) {
    return false;
  }
  const dayOfMonth = schedule.daysOfMonth.has(date.getDate());
  const dayOfWeek = schedule.daysOfWeek.has(date.getDay());
  return schedule.eitherDay ? dayOfMonth || dayOfWeek : dayOfMonth && dayOfWeek;
}
