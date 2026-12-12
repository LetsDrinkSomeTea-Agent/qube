import { describe, expect, test } from 'bun:test';
import { sanitizeNextPath } from './next-path';

describe('sanitizeNextPath', () => {
  test('lässt interne Pfade mit Query durch', () => {
    expect(sanitizeNextPath('/container/abc?tab=logs')).toBe('/container/abc?tab=logs');
  });

  test.each([
    undefined,
    null,
    42,
    '',
    'container',
    '//evil.example',
    'https://evil.example',
    '/\\evil',
    '/login',
    '/login?next=/x',
  ])('fällt bei %p auf /container zurück', (raw) => {
    expect(sanitizeNextPath(raw)).toBe('/container');
  });
});
