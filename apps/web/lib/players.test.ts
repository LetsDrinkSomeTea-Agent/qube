import { describe, expect, test } from 'bun:test';
import { formatPlayerCount, toPlayerStatus } from './players';

describe('toPlayerStatus', () => {
  test('liefert die Liste', () => {
    expect(toPlayerStatus({ data: { online: ['a'], max: 10 }, status: null })).toEqual({
      kind: 'online',
      online: ['a'],
      max: 10,
    });
  });

  test('409 heißt: Server startet noch', () => {
    expect(toPlayerStatus({ data: null, status: 409 })).toEqual({ kind: 'starting' });
  });

  test('anderer Fehler: nicht verfügbar', () => {
    expect(toPlayerStatus({ data: null, status: 500 })).toEqual({ kind: 'unavailable' });
    expect(toPlayerStatus({ data: null, status: null })).toEqual({ kind: 'unavailable' });
  });
});

describe('formatPlayerCount', () => {
  test('mit und ohne Maximum', () => {
    expect(formatPlayerCount(3, 20)).toBe('3/20');
    expect(formatPlayerCount(3)).toBe('3');
  });
});
