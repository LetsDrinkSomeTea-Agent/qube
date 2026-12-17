import { describe, expect, test } from 'bun:test';
import { decodeConnectionCode, encodeConnectionCode } from './code';

const KEY_A = `${'A'.repeat(43)}=`;
const KEY_B = `${'b/+'.repeat(14)}b=`;
const payload = {
  endpoint: 'vps.example.org:25100',
  peerPublicKey: KEY_A,
  privateKey: KEY_B,
  portRange: '25000-25099',
};
const code = encodeConnectionCode(payload);

describe('connection code', () => {
  test('has the prefix and round-trips', () => {
    expect(code.startsWith('qt1_')).toBe(true);
    expect(decodeConnectionCode(code)).toEqual({
      endpoint: 'vps.example.org:25100',
      host: 'vps.example.org',
      peerPublicKey: KEY_A,
      privateKey: KEY_B,
      portRange: { from: 25000, to: 25099 },
      web: 'off',
    });
  });

  test('web mode: missing (older code) is off, the three modes are kept', () => {
    expect(decodeConnectionCode(code).web).toBe('off');
    for (const web of ['dnat', 'proxy', 'off'] as const) {
      expect(decodeConnectionCode(encodeConnectionCode({ ...payload, web })).web).toBe(web);
    }
  });

  test('web mode: anything else is an error', () => {
    for (const web of ['nginx', '', null, 1]) {
      const bad = encodeConnectionCode({ ...payload, web } as unknown as typeof payload);
      expect(() => decodeConnectionCode(bad)).toThrow('web must be one of dnat, proxy, off');
    }
  });

  test('ignores whitespace and line breaks of a pasted code', () => {
    const wrapped = `  ${code.slice(0, 20)}\n${code.slice(20, 40)} \r\n${code.slice(40)}\n`;
    expect(decodeConnectionCode(wrapped).host).toBe('vps.example.org');
  });

  test('accepts an IPv4 endpoint', () => {
    const ip = encodeConnectionCode({ ...payload, endpoint: '203.0.113.10:25100' });
    expect(decodeConnectionCode(ip).host).toBe('203.0.113.10');
  });

  test('rejects a wrong prefix and damaged content', () => {
    expect(() => decodeConnectionCode('')).toThrow('must start with qt1_');
    expect(() => decodeConnectionCode(code.replace('qt1_', 'qt2_'))).toThrow('must start with');
    expect(() => decodeConnectionCode('qt1_%%%')).toThrow('damaged');
    expect(() => decodeConnectionCode('qt1_' + Buffer.from('[]').toString('base64url'))).toThrow(
      'damaged'
    );
    expect(() => decodeConnectionCode(code.slice(0, -10))).toThrow('damaged');
  });

  test.each([
    ['endpoint without port', { endpoint: 'vps.example.org' }, 'endpoint'],
    ['endpoint with port 0', { endpoint: 'vps.example.org:0' }, 'endpoint'],
    ['endpoint with port too big', { endpoint: 'vps.example.org:70000' }, 'endpoint'],
    ['endpoint with a space', { endpoint: 'vps example:25100' }, 'endpoint'],
    ['short peer key', { peerPublicKey: 'abc=' }, 'peerPublicKey'],
    ['peer key without padding', { peerPublicKey: 'A'.repeat(44) }, 'peerPublicKey'],
    ['private key with bad characters', { privateKey: `${'-'.repeat(43)}=` }, 'privateKey'],
    ['port range reversed', { portRange: '25099-25000' }, 'portRange'],
    ['port range as text', { portRange: 'all' }, 'portRange'],
    ['port range missing', { portRange: undefined }, 'portRange'],
  ])('rejects %s', (_name, change, field) => {
    const bad = encodeConnectionCode({ ...payload, ...change } as typeof payload);
    expect(() => decodeConnectionCode(bad)).toThrow(field);
  });
});
