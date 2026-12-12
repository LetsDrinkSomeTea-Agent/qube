import { describe, expect, test } from 'bun:test';
import { parsePortSpec } from '.';

describe('parsePortSpec', () => {
  test('defaults to tcp', () => {
    expect(parsePortSpec('25565')).toEqual({ port: 25565, protocol: 'tcp' });
    expect(parsePortSpec(8080)).toEqual({ port: 8080, protocol: 'tcp' });
  });

  test('reads the protocol', () => {
    expect(parsePortSpec('19132/udp')).toEqual({ port: 19132, protocol: 'udp' });
    expect(parsePortSpec('25565/tcp')).toEqual({ port: 25565, protocol: 'tcp' });
  });

  test('rejects invalid ports and protocols', () => {
    expect(() => parsePortSpec('abc')).toThrow();
    expect(() => parsePortSpec('70000/tcp')).toThrow();
    expect(() => parsePortSpec('25565/sctp')).toThrow();
  });
});
