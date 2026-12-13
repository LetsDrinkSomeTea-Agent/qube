import { describe, expect, test } from 'bun:test';
import { parseMemAvailableMb } from '.';

describe('parseMemAvailableMb', () => {
  test('converts kB to MB', () => {
    const meminfo =
      'MemTotal:        4194304 kB\nMemFree:         1357824 kB\nMemAvailable:    2157568 kB\n';
    expect(parseMemAvailableMb(meminfo)).toBe(2107);
  });

  test('is null when the line is missing (old kernels, other systems)', () => {
    expect(parseMemAvailableMb('MemTotal: 4194304 kB\nMemFree: 1 kB\n')).toBeNull();
    expect(parseMemAvailableMb('')).toBeNull();
  });
});
