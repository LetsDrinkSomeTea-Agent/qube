import { describe, expect, test } from 'bun:test';
import { readAuthConfig, verifyCredentials } from './credentials';

const SECRET = 'x'.repeat(32);

describe('readAuthConfig', () => {
  test('liest Pflichtwerte, Benutzer defaultet auf admin', () => {
    expect(readAuthConfig({ QUBE_ADMIN_PASSWORD: 'pw', QUBE_SESSION_SECRET: SECRET })).toEqual({
      ok: true,
      config: { user: 'admin', password: 'pw', sessionSecret: SECRET },
    });
  });

  test('meldet fehlende Variablen ohne Werte', () => {
    const result = readAuthConfig({});
    expect(result).toEqual({
      ok: false,
      problems: ['QUBE_ADMIN_PASSWORD fehlt', 'QUBE_SESSION_SECRET fehlt'],
    });
  });

  test('zu kurzes Secret ist ein Fehler und wird nicht ausgegeben', () => {
    const result = readAuthConfig({ QUBE_ADMIN_PASSWORD: 'pw', QUBE_SESSION_SECRET: 'kurz' });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('kurz"');
  });
});

describe('verifyCredentials', () => {
  const config = { user: 'admin', password: 'geheim', sessionSecret: SECRET };

  test('akzeptiert richtige Daten', async () => {
    expect(await verifyCredentials(config, 'admin', 'geheim')).toBe(true);
  });

  test.each([
    ['admin', 'falsch'],
    ['root', 'geheim'],
    ['', ''],
    ['admin', 'geheim '],
  ])('lehnt %p / %p ab', async (user, password) => {
    expect(await verifyCredentials(config, user, password)).toBe(false);
  });
});
