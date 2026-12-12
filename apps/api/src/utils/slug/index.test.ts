import { describe, expect, test } from 'bun:test';
import { isSlugTaken, isValidSubdomain, makeUniqueSlug, slugify } from '.';

describe('slugify', () => {
  test('lower-cases and joins words with dashes', () => {
    expect(slugify('Mein Server 1')).toBe('mein-server-1');
    expect(slugify('  --Hello,   World!--  ')).toBe('hello-world');
  });

  test('transliterates German umlauts and strips other accents', () => {
    expect(slugify('Größe für Ärzte')).toBe('groesse-fuer-aerzte');
    expect(slugify('Café Österreich')).toBe('cafe-oesterreich');
  });

  test('limits the length to 40 without a trailing dash', () => {
    const slug = slugify(`${'a'.repeat(39)} bbb`);
    expect(slug).toBe('a'.repeat(39));
    expect(slugify('x'.repeat(100))).toHaveLength(40);
  });

  test('falls back for names without usable characters', () => {
    expect(slugify('!!!')).toBe('server');
    expect(slugify('')).toBe('server');
  });

  test('always yields a valid subdomain', () => {
    for (const name of ['Ünïcödé ✨', 'A', '-x-', '1 2 3', 'y'.repeat(60)]) {
      expect(isValidSubdomain(slugify(name))).toBe(true);
    }
  });
});

describe('isValidSubdomain', () => {
  test('accepts DNS labels up to 40 characters', () => {
    expect(isValidSubdomain('a')).toBe(true);
    expect(isValidSubdomain('my-server-2')).toBe(true);
    expect(isValidSubdomain('a'.repeat(40))).toBe(true);
  });

  test('rejects everything else', () => {
    expect(isValidSubdomain('a'.repeat(41))).toBe(false);
    expect(isValidSubdomain('-a')).toBe(false);
    expect(isValidSubdomain('a-')).toBe(false);
    expect(isValidSubdomain('Abc')).toBe(false);
    expect(isValidSubdomain('a.b')).toBe(false);
    expect(isValidSubdomain('')).toBe(false);
  });
});

describe('makeUniqueSlug', () => {
  test('keeps a free slug', () => {
    expect(makeUniqueSlug('a', new Set(['b']))).toBe('a');
  });

  test('counts up from -2', () => {
    expect(makeUniqueSlug('a', new Set(['a']))).toBe('a-2');
    expect(makeUniqueSlug('a', new Set(['a', 'a-2', 'a-3']))).toBe('a-4');
  });

  test('keeps the result within 40 characters', () => {
    const base = 'x'.repeat(40);
    const slug = makeUniqueSlug(base, new Set([base]));
    expect(slug).toBe(`${'x'.repeat(38)}-2`);
    expect(isValidSubdomain(slug)).toBe(true);
  });

  test('never hands out platform names', () => {
    expect(isSlugTaken('qube', new Set())).toBe(true);
    expect(makeUniqueSlug('qube', new Set())).toBe('qube-2');
  });
});
