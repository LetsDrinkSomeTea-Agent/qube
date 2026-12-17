import { describe, expect, test } from 'bun:test';
import { savedTunnel } from '../../modules/tunnel/fixture';
import {
  pathSegment,
  readDnsConfig,
  readDnsProvider,
  relativeRecordName,
  srvRecordName,
  srvValue,
} from '.';

describe('pathSegment', () => {
  test('encodes what is not URL-safe, but keeps wildcard and apex literal', () => {
    expect(pathSegment('_minecraft._tcp.survival.qube')).toBe('_minecraft._tcp.survival.qube');
    expect(pathSegment('a/b?c')).toBe('a%2Fb%3Fc');
    expect(pathSegment('*.qube')).toBe('*.qube');
    expect(pathSegment('@')).toBe('@');
  });
});

describe('readDnsConfig', () => {
  const full = {
    QUBE_DNS_PROVIDER: 'hetzner',
    HETZNER_API_TOKEN: 't',
    QUBE_DNS_ZONE: 'example.org.',
    QUBE_GAME_HOST: 'play.example.org',
  };

  test('off without a provider', () => {
    expect(readDnsConfig({}, null)).toBeNull();
    expect(readDnsProvider({})).toBeNull();
  });

  test('reads a complete configuration', () => {
    expect(readDnsConfig(full, null)).toEqual({
      provider: 'hetzner',
      token: 't',
      zone: 'example.org',
      target: 'play.example.org',
    });
  });

  test('an incomplete or wrong provider is an error', () => {
    expect(() => readDnsConfig({ ...full, QUBE_DNS_PROVIDER: 'cloudflare' }, null)).toThrow();
    expect(() => readDnsConfig({ ...full, HETZNER_API_TOKEN: '' }, null)).toThrow();
    expect(() => readDnsConfig({ ...full, QUBE_DNS_ZONE: undefined }, null)).toThrow();
  });

  test('no host name as target: SRV records are off, not an error', () => {
    expect(readDnsConfig({ ...full, QUBE_GAME_HOST: '203.0.113.10' }, null)).toBeNull();
    expect(readDnsConfig({ ...full, QUBE_GAME_HOST: undefined }, null)).toBeNull();
    expect(readDnsProvider({ ...full, QUBE_GAME_HOST: undefined })?.zone).toBe('example.org');
  });

  test('the saved tunnel decides the target over QUBE_GAME_HOST', () => {
    const saved = savedTunnel({ gameHost: 'mc.example.org' });
    expect(readDnsConfig(full, saved)?.target).toBe('mc.example.org');
    expect(readDnsConfig(full, savedTunnel())?.target).toBe('vps.example.org');
    expect(readDnsConfig(full, savedTunnel({ endpoint: '203.0.113.10:25100' }))).toBeNull();
  });
});

describe('relativeRecordName', () => {
  test('relative to the zone, @ for the zone itself, null outside', () => {
    expect(relativeRecordName('play.qube.example.org', 'example.org')).toBe('play.qube');
    expect(relativeRecordName('example.org', 'example.org')).toBe('@');
    expect(relativeRecordName('badexample.org', 'example.org')).toBeNull();
  });
});

describe('srvRecordName', () => {
  test('relative to the zone', () => {
    expect(
      srvRecordName({
        service: 'minecraft',
        protocol: 'tcp',
        domain: 'survival.qube.example.org',
        zone: 'example.org',
      })
    ).toBe('_minecraft._tcp.survival.qube');
  });

  test('null outside the zone (no suffix match on a label boundary)', () => {
    expect(
      srvRecordName({
        service: 'minecraft',
        protocol: 'tcp',
        domain: 'survival.badexample.org',
        zone: 'example.org',
      })
    ).toBeNull();
  });
});

test('srvValue points to the fully qualified target', () => {
  expect(srvValue(25001, 'play.example.org')).toBe('0 5 25001 play.example.org.');
});
