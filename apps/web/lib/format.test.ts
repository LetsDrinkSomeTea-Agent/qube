import { describe, expect, test } from 'bun:test';
import { formatByteProgress, formatBytes, formatMb, formatMbUsage, formatPercent } from './format';

const MB = 1024 * 1024;

describe('formatMb', () => {
  test('rundet und trennt Tausender', () => {
    expect(formatMb(2048)).toBe('2,048 MB');
    expect(formatMb(511.6)).toBe('512 MB');
  });
});

describe('formatMbUsage', () => {
  test('mit und ohne Limit', () => {
    expect(formatMbUsage(512, 2048)).toBe('512 / 2,048 MB');
    expect(formatMbUsage(512, null)).toBe('512 MB');
  });
});

describe('formatByteProgress', () => {
  test('zeigt Bytes als MB', () => {
    expect(formatByteProgress(123 * MB, 336 * MB)).toBe('123 / 336 MB');
    expect(formatByteProgress(0, 336.4 * MB)).toBe('0 / 336 MB');
  });
});

describe('formatPercent', () => {
  test('eine Nachkommastelle, ohne überflüssige Nullen', () => {
    expect(formatPercent(12.345)).toBe('12.3 %');
    expect(formatPercent(0)).toBe('0 %');
    expect(formatPercent(150)).toBe('150 %');
  });
});

describe('formatBytes', () => {
  test('wählt die Einheit', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(91)).toBe('91 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1127882)).toBe('1.1 MB');
    expect(formatBytes(5 * 1024 * MB)).toBe('5 GB');
  });
});
