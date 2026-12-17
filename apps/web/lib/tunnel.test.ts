import { describe, expect, test } from 'bun:test';
import {
  buildSaveRequest,
  describeDisconnect,
  describeHandshake,
  describeState,
  describeTunnelError,
  describeWebMode,
  formatAgo,
  normalizeConnectionCode,
  normalizeGameHost,
} from './tunnel';

const NOW = Date.parse('2026-01-01T12:00:00Z');
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

describe('normalizeConnectionCode', () => {
  test('keeps a clean code', () => {
    expect(normalizeConnectionCode('qt1_abc-DEF_123=')).toBe('qt1_abc-DEF_123=');
  });

  test('extracts the code from pasted script output', () => {
    const output = 'Done.\n  Connection code:\n\n  "qt1_abc123"  \nEnjoy';
    expect(normalizeConnectionCode(output)).toBe('qt1_abc123');
  });

  test('joins a hard-wrapped code', () => {
    expect(normalizeConnectionCode('qt1_abc123\n  def-456_\r\nghi=\n')).toBe(
      'qt1_abc123def-456_ghi='
    );
    expect(normalizeConnectionCode('Code:\n  qt1_abc\n  def\n\nPaste it into qube.')).toBe(
      'qt1_abcdef'
    );
  });

  test('stops at a line with more than the code', () => {
    expect(normalizeConnectionCode('qt1_abc\nPaste it into qube')).toBe('qt1_abc');
  });

  test('passes unknown text through trimmed, so the API can reject it', () => {
    expect(normalizeConnectionCode('  nonsense ')).toBe('nonsense');
  });
});

describe('normalizeGameHost', () => {
  test('empty means default', () => {
    expect(normalizeGameHost('   ')).toBeNull();
  });

  test('trims', () => {
    expect(normalizeGameHost(' play.example.com ')).toBe('play.example.com');
  });
});

describe('formatAgo', () => {
  test('seconds, minutes, hours, days', () => {
    expect(formatAgo(ago(12), NOW)).toBe('12 s ago');
    expect(formatAgo(ago(150), NOW)).toBe('2 min ago');
    expect(formatAgo(ago(7300), NOW)).toBe('2 h ago');
    expect(formatAgo(ago(200000), NOW)).toBe('2 d ago');
  });

  test('clock skew never gives negative values', () => {
    expect(formatAgo(ago(-5), NOW)).toBe('0 s ago');
  });

  test('no handshake', () => {
    expect(formatAgo(null, NOW)).toBe('never');
  });
});

describe('describeHandshake', () => {
  test('falls back to a fixed date before the browser clock is known', () => {
    expect(describeHandshake(null, null)).toBe('never');
    expect(describeHandshake(ago(5), null)).not.toContain('ago');
    expect(describeHandshake(ago(5), NOW)).toBe('5 s ago');
  });
});

describe('describeState', () => {
  test('colors by state', () => {
    expect(describeState('connected').badgeClass).toContain('green');
    expect(describeState('starting').badgeClass).toContain('amber');
    expect(describeState('no-handshake').badgeClass).toContain('amber');
    expect(describeState('error').badgeClass).toContain('red');
  });
});

describe('describeTunnelError', () => {
  test('missing route explains the version mismatch', () => {
    expect(describeTunnelError('NOT_FOUND', 404)).toContain('does not support the tunnel');
  });

  test('other errors keep the original text', () => {
    expect(describeTunnelError('API not reachable', null)).toContain('API not reachable');
  });
});

describe('buildSaveRequest', () => {
  const fields = { code: 'qt1_abc', gameHost: null, pointDomain: true };

  test('sends pointDomain when DNS automation is available', () => {
    expect(buildSaveRequest({ ...fields, dnsAvailable: true })).toEqual({
      code: 'qt1_abc',
      gameHost: null,
      pointDomain: true,
    });
    expect(
      buildSaveRequest({ ...fields, pointDomain: false, dnsAvailable: true }).pointDomain
    ).toBe(false);
  });

  test('leaves pointDomain out without DNS automation', () => {
    expect(buildSaveRequest({ ...fields, dnsAvailable: false })).toEqual({
      code: 'qt1_abc',
      gameHost: null,
    });
  });
});

describe('describeWebMode', () => {
  test('one text per mode', () => {
    expect(describeWebMode('dnat')).toBe('Forwarded by the VPS');
    expect(describeWebMode('proxy')).toBe('Through the VPS web server (see README)');
    expect(describeWebMode('off')).toBe('Not forwarded (game ports only)');
    expect(describeWebMode(null)).toBe('-');
  });
});

describe('describeDisconnect', () => {
  test('mentions the reset of managed records only when there are some', () => {
    expect(describeDisconnect({ domainRecords: [] })).not.toContain('previous values');
    expect(describeDisconnect({ domainRecords: ['qube.example.org'] })).toContain(
      'previous values'
    );
  });
});
