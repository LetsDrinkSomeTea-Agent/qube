import { describe, expect, test } from 'bun:test';
import { appendLines, MAX_LOG_LINES, parseLogEvent, splitOutput } from './console-log';

describe('appendLines', () => {
  test('hängt in Eingangsreihenfolge an', () => {
    expect(appendLines([1, 2], [3, 4])).toEqual([1, 2, 3, 4]);
  });

  test('behält höchstens 1000 Zeilen und verwirft die ältesten', () => {
    const full = Array.from({ length: MAX_LOG_LINES }, (_, i) => i);
    const result = appendLines(full, [MAX_LOG_LINES, MAX_LOG_LINES + 1]);
    expect(result).toHaveLength(MAX_LOG_LINES);
    expect(result[0]).toBe(2);
    expect(result.at(-1)).toBe(MAX_LOG_LINES + 1);
  });

  test('kürzt auch einen einzelnen Schub über dem Limit', () => {
    const burst = Array.from({ length: 5 }, (_, i) => i);
    expect(appendLines([], burst, 3)).toEqual([2, 3, 4]);
  });

  test('verändert den Eingang nicht', () => {
    const buffer = [1];
    appendLines(buffer, [2]);
    expect(buffer).toEqual([1]);
  });
});

describe('parseLogEvent', () => {
  test('liest stdout und stderr', () => {
    expect(parseLogEvent('{"stream":"stderr","line":"boom"}')).toEqual({
      stream: 'stderr',
      line: 'boom',
    });
  });

  test('ignoriert Ungültiges', () => {
    expect(parseLogEvent('not json')).toBeNull();
    expect(parseLogEvent('null')).toBeNull();
    expect(parseLogEvent('{"stream":"other","line":"x"}')).toBeNull();
    expect(parseLogEvent('{"stream":"stdout"}')).toBeNull();
  });
});

describe('splitOutput', () => {
  test('teilt in Zeilen und schneidet das Zeilenende ab', () => {
    expect(splitOutput('a\nb\n')).toEqual(['a', 'b']);
  });

  test('leere Ausgabe wird ein Hinweis', () => {
    expect(splitOutput('')).toEqual(['(no output)']);
  });
});
