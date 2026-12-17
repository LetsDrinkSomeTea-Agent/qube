import { describe, expect, test } from 'bun:test';
import { readDnsConfig, srvRecordName, srvValue } from '.';

describe('readDnsConfig', () => {
  const full = {
    QUBE_DNS_PROVIDER: 'hetzner',
    HETZNER_API_TOKEN: 't',
    QUBE_DNS_ZONE: 'example.org.',
    QUBE_GAME_HOST: 'play.example.org',
  };

  test('off without a provider', () => {
    expect(readDnsConfig({})).toBeNull();
  });

  test('reads a complete configuration', () => {
    expect(readDnsConfig(full)).toEqual({
      provider: 'hetzner',
      token: 't',
      zone: 'example.org',
      target: 'play.example.org',
    });
  });

  test('an incomplete or wrong configuration is an error', () => {
    expect(() => readDnsConfig({ ...full, QUBE_DNS_PROVIDER: 'cloudflare' })).toThrow();
    expect(() => readDnsConfig({ ...full, HETZNER_API_TOKEN: '' })).toThrow();
    expect(() => readDnsConfig({ ...full, QUBE_DNS_ZONE: undefined })).toThrow();
    expect(() => readDnsConfig({ ...full, QUBE_GAME_HOST: '203.0.113.10' })).toThrow();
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
