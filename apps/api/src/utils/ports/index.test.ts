import { describe, expect, test } from 'bun:test';
import { findFreePortRange } from '.';

const find = (params: {
  from: number;
  count?: number;
  protocols?: ('tcp' | 'udp')[];
  reserved?: string[];
}) =>
  findFreePortRange({
    from: params.from,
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
