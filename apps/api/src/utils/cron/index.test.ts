import { describe, expect, test } from 'bun:test';
import { matchesCron, parseCron } from '.';

/** Local time, so the tests do not depend on the TZ of the machine. */
const at = (iso: string) => new Date(iso);

describe('parseCron', () => {
  test('accepts the daily default', () => {
    const schedule = parseCron('0 4 * * *');
    expect([...schedule.minutes]).toEqual([0]);
    expect([...schedule.hours]).toEqual([4]);
    expect(schedule.daysOfMonth.size).toBe(31);
    expect(schedule.months.size).toBe(12);
  });

  test('expands lists, ranges and steps', () => {
    const schedule = parseCron('*/15 8-10,20 * * 1-5');
    expect([...schedule.minutes]).toEqual([0, 15, 30, 45]);
    expect([...schedule.hours]).toEqual([8, 9, 10, 20]);
    expect([...schedule.daysOfWeek]).toEqual([1, 2, 3, 4, 5]);
  });

  test('a start with a step runs to the end of the field', () => {
    expect([...parseCron('10/20 * * * *').minutes]).toEqual([10, 30, 50]);
  });

  test('reads 7 as Sunday', () => {
    expect([...parseCron('0 0 * * 7').daysOfWeek]).toEqual([0]);
  });

  test.each([
    ['* * * *', '5 fields'],
    ['60 * * * *', 'outside'],
    ['* 24 * * *', 'outside'],
    ['* * 0 * *', 'outside'],
    ['a * * * *', 'not a number'],
    ['5-1 * * * *', 'backwards'],
    ['*/0 * * * *', 'outside'],
    ['1/2/3 * * * *', 'invalid'],
  ])('rejects %p', (expression, reason) => {
    expect(() => parseCron(expression)).toThrow(reason);
  });
});

describe('matchesCron', () => {
  test('every minute matches always', () => {
    expect(matchesCron(parseCron('* * * * *'), at('2026-12-13T10:37:00'))).toBe(true);
  });

  test('matches the minute and hour exactly', () => {
    const schedule = parseCron('0 4 * * *');
    expect(matchesCron(schedule, at('2026-12-13T04:00:30'))).toBe(true);
    expect(matchesCron(schedule, at('2026-12-13T04:01:00'))).toBe(false);
    expect(matchesCron(schedule, at('2026-12-13T05:00:00'))).toBe(false);
  });

  test('weekday restriction (2026-12-13 is a Sunday)', () => {
    const weekdays = parseCron('0 4 * * 1-5');
    expect(matchesCron(weekdays, at('2026-12-13T04:00:00'))).toBe(false);
    expect(matchesCron(weekdays, at('2026-12-14T04:00:00'))).toBe(true);
  });

  test('day of month and weekday together fire on either', () => {
    const schedule = parseCron('0 0 1 * 0');
    expect(matchesCron(schedule, at('2026-12-01T00:00:00'))).toBe(true); // the 1st (a Tuesday)
    expect(matchesCron(schedule, at('2026-12-13T00:00:00'))).toBe(true); // a Sunday
    expect(matchesCron(schedule, at('2026-12-14T00:00:00'))).toBe(false);
  });

  test('a day field starting with * is unrestricted: day of month and weekday must both match', () => {
    // every second day of the month (1st, 3rd, … ) and a Monday: 2026-12-07 is a Monday and an odd day
    const schedule = parseCron('0 4 */2 * 1');
    expect(matchesCron(schedule, at('2026-12-07T04:00:00'))).toBe(true);
    expect(matchesCron(schedule, at('2026-12-14T04:00:00'))).toBe(false); // Monday, but an even day
    expect(matchesCron(schedule, at('2026-12-09T04:00:00'))).toBe(false); // odd day, but a Wednesday
  });

  test('month restriction', () => {
    const schedule = parseCron('0 0 1 6 *');
    expect(matchesCron(schedule, at('2026-06-01T00:00:00'))).toBe(true);
    expect(matchesCron(schedule, at('2026-07-01T00:00:00'))).toBe(false);
  });
});
