import { describe, expect, test } from 'bun:test';
import { savedTunnel } from '../../modules/tunnel/fixture';
import { findFreePortRange, getPortRange, parsePortRange, searchStart } from '.';

const find = (params: {
  from: number;
  to?: number;
  count?: number;
  protocols?: ('tcp' | 'udp')[];
  reserved?: string[];
}) =>
  findFreePortRange({
    from: params.from,
    to: params.to,
    count: params.count ?? 1,
    protocols: params.protocols ?? ['tcp'],
    reserved: new Set(params.reserved),
  });

describe('findFreePortRange', () => {
  test('prefers the wished port', () => {
    expect(find({ from: 25565 })).toBe(25565);
  });

  test('skips reserved ports', () => {
    expect(find({ from: 25565, reserved: ['25565/tcp', '25566/tcp'] })).toBe(25567);
  });

  test('tcp and udp are reserved independently', () => {
    expect(find({ from: 7777, protocols: ['udp'], reserved: ['7777/tcp'] })).toBe(7777);
    expect(find({ from: 7777, protocols: ['tcp'], reserved: ['7777/tcp'] })).toBe(7778);
  });

  test('a range needs all of its ports free', () => {
    expect(find({ from: 2456, count: 2, protocols: ['udp'] })).toBe(2456);
    expect(find({ from: 2456, count: 2, protocols: ['udp'], reserved: ['2457/udp'] })).toBe(2458);
    expect(find({ from: 2456, count: 2, protocols: ['udp'], reserved: ['2456/udp'] })).toBe(2457);
  });

  test('all protocols of a port must be free at the same number', () => {
    const both = { from: 7777, protocols: ['udp', 'tcp'] as ('tcp' | 'udp')[] };
    expect(find({ ...both })).toBe(7777);
    expect(find({ ...both, reserved: ['7777/tcp'] })).toBe(7778);
    expect(find({ ...both, reserved: ['7777/udp', '7778/tcp'] })).toBe(7779);
  });

  test('a range may not exceed the port space', () => {
    expect(find({ from: 65535, count: 2 })).toBeNull();
    expect(find({ from: 65534, count: 2 })).toBe(65534);
  });

  test('gives up after the search range', () => {
    const reserved = Array.from({ length: 1001 }, (_, i) => `${3000 + i}/tcp`);
    expect(find({ from: 3000, reserved })).toBeNull();
  });
});

describe('port range (QUBE_PORT_RANGE)', () => {
  test('parses FROM-TO, empty means no limit', () => {
    expect(parsePortRange('25000-25099')).toEqual({ from: 25000, to: 25099 });
    expect(parsePortRange(' 25000 - 25099 ')).toEqual({ from: 25000, to: 25099 });
    expect(parsePortRange(undefined)).toBeNull();
    expect(parsePortRange('')).toBeNull();
  });

  test('rejects typos', () => {
    for (const bad of ['25000', '25100-25000', '0-10', '25000-70000', 'a-b']) {
      expect(() => parsePortRange(bad)).toThrow();
    }
  });

  test('the wished port only counts when the whole range of ports fits', () => {
    const range = { from: 25000, to: 25099 };
    expect(searchStart(25565, 1, range)).toBe(25000);
    expect(searchStart(25050, 1, range)).toBe(25050);
    expect(searchStart(25099, 2, range)).toBe(25000);
    expect(searchStart(25565, 1, null)).toBe(25565);
  });

  test('never runs past the end of the range', () => {
    expect(find({ from: 25098, to: 25099, count: 2 })).toBe(25098);
    expect(find({ from: 25099, to: 25099, count: 2 })).toBeNull();
    expect(find({ from: 25098, to: 25099, reserved: ['25098/tcp', '25099/tcp'] })).toBeNull();
  });
});

describe('getPortRange', () => {
  test('the saved tunnel code wins over QUBE_PORT_RANGE', () => {
    const env = { QUBE_PORT_RANGE: '30000-30009' };
    expect(getPortRange(env, savedTunnel())).toEqual({ from: 25000, to: 25099 });
    expect(getPortRange(env, null)).toEqual({ from: 30000, to: 30009 });
    expect(getPortRange({}, null)).toBeNull();
  });
});
