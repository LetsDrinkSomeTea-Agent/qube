import { describe, expect, test } from 'bun:test';
import { isMemoryLow, percentOf } from './system-memory';

describe('isMemoryLow', () => {
  test('unter 1 GB ist knapp', () => {
    expect(isMemoryLow({ memoryTotalMb: 4096, memoryAvailableMb: 900 })).toBe(true);
    expect(isMemoryLow({ memoryTotalMb: 4096, memoryAvailableMb: 2000 })).toBe(false);
  });

  test('auf großen Hosts zählen 10 %', () => {
    expect(isMemoryLow({ memoryTotalMb: 65536, memoryAvailableMb: 6000 })).toBe(true);
    expect(isMemoryLow({ memoryTotalMb: 65536, memoryAvailableMb: 7000 })).toBe(false);
  });

  test('unbekannter Wert warnt nicht', () => {
    expect(isMemoryLow({ memoryTotalMb: 4096, memoryAvailableMb: null })).toBe(false);
  });
});

describe('percentOf', () => {
  test('klemmt auf 0–100 und teilt nie durch 0', () => {
    expect(percentOf(512, 2048)).toBe(25);
    expect(percentOf(3000, 2048)).toBe(100);
    expect(percentOf(-1, 2048)).toBe(0);
    expect(percentOf(5, 0)).toBe(0);
  });
});
