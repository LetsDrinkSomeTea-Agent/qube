import { describe, expect, test } from 'bun:test';
import { savedTunnel } from './fixture';
import { parseGameHost, planGameHost } from './plan';

describe('parseGameHost', () => {
  test('trims, lower-cases, drops a trailing dot; empty is null', () => {
    expect(parseGameHost(' Play.Example.org. ')).toBe('play.example.org');
    expect(parseGameHost('')).toBeNull();
    expect(parseGameHost('  ')).toBeNull();
    expect(parseGameHost(null)).toBeNull();
    expect(parseGameHost(undefined)).toBeNull();
  });

  test('refuses anything that is not a host name', () => {
    for (const bad of [
      'play example.org',
      'play.example.org:25565',
      'https://play.example.org',
      '-a.org',
    ]) {
      expect(() => parseGameHost(bad)).toThrow('not a host name');
    }
  });
});

describe('planGameHost', () => {
  const vpsIp = savedTunnel({ endpoint: '203.0.113.10:25100' }).connection;
  const vpsName = savedTunnel().connection;
  const dns = { domain: 'qube.example.org', zone: 'example.org' };

  test('a requested host is used as it is, without a record', () => {
    expect(planGameHost({ requested: 'mc.example.net', connection: vpsIp, ...dns })).toEqual({
      gameHost: 'mc.example.net',
      record: null,
    });
  });

  test('without a host: play.<DOMAIN> with an A record to the VPS IP', () => {
    expect(planGameHost({ requested: null, connection: vpsIp, ...dns })).toEqual({
      gameHost: 'play.qube.example.org',
      record: { name: 'play.qube', ip: '203.0.113.10' },
    });
  });

  test('no automation, no domain, a VPS host name or a domain outside the zone: the VPS host', () => {
    const none = { gameHost: null, record: null };
    expect(
      planGameHost({ requested: null, connection: vpsIp, domain: dns.domain, zone: null })
    ).toEqual(none);
    expect(
      planGameHost({ requested: null, connection: vpsIp, domain: null, zone: dns.zone })
    ).toEqual(none);
    expect(planGameHost({ requested: null, connection: vpsName, ...dns })).toEqual(none);
    expect(
      planGameHost({ requested: null, connection: vpsIp, domain: 'qube.other.net', zone: dns.zone })
    ).toEqual(none);
  });
});
