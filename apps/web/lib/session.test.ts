import { describe, expect, test } from 'bun:test';
import { SESSION_TTL_S, createSessionToken, verifySessionToken } from './session';

const SECRET = 'a'.repeat(32);
const NOW_S = 1_800_000_000;

describe('session token', () => {
  test('gültiges Token liefert Nutzer und Ablaufzeit', async () => {
    const token = await createSessionToken('admin', SECRET, NOW_S);
    expect(await verifySessionToken(token, SECRET, NOW_S + 60)).toEqual({
      user: 'admin',
      exp: NOW_S + SESSION_TTL_S,
    });
  });

  test('abgelaufenes Token wird abgelehnt', async () => {
    const token = await createSessionToken('admin', SECRET, NOW_S);
    expect(await verifySessionToken(token, SECRET, NOW_S + SESSION_TTL_S)).toBeNull();
    expect(await verifySessionToken(token, SECRET, NOW_S + SESSION_TTL_S - 1)).not.toBeNull();
  });

  test('manipulierte Nutzdaten werden abgelehnt', async () => {
    const token = await createSessionToken('admin', SECRET, NOW_S);
    const [, signature] = token.split('.');
    const forged = btoa(JSON.stringify({ user: 'root', exp: NOW_S + SESSION_TTL_S })).replace(
      /=+$/,
      ''
    );
    expect(await verifySessionToken(`${forged}.${signature}`, SECRET, NOW_S)).toBeNull();
  });

  test('manipulierte Signatur wird abgelehnt', async () => {
    const token = await createSessionToken('admin', SECRET, NOW_S);
    const flipped = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    expect(await verifySessionToken(flipped, SECRET, NOW_S)).toBeNull();
  });

  test('falsches Secret wird abgelehnt', async () => {
    const token = await createSessionToken('admin', SECRET, NOW_S);
    expect(await verifySessionToken(token, 'b'.repeat(32), NOW_S)).toBeNull();
  });

  test.each([undefined, '', 'abc', 'a.b.c', '!!!.???'])('Müll %p wird abgelehnt', async (token) => {
    expect(await verifySessionToken(token, SECRET, NOW_S)).toBeNull();
  });
});
