import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { savedTunnel } from '../../modules/tunnel/fixture';
import {
  DnsService,
  pathSegment,
  readDnsConfig,
  readDnsProvider,
  recordTtl,
  recordValues,
  relativeRecordName,
  resolveIpv4,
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

describe('recordValues', () => {
  test('reads the values of a Hetzner rrset answer', () => {
    const body = { rrset: { records: [{ value: '198.51.100.1' }, { value: '198.51.100.2' }] } };
    expect(recordValues(body)).toEqual(['198.51.100.1', '198.51.100.2']);
  });

  test('anything else is empty', () => {
    expect(recordValues(null)).toEqual([]);
    expect(recordValues({ rrset: {} })).toEqual([]);
    expect(recordValues({ rrset: { records: [{ comment: 'x' }] } })).toEqual([]);
  });
});

describe('recordTtl', () => {
  test('the TTL of a Hetzner rrset answer, null for the zone default or no answer', () => {
    expect(recordTtl({ rrset: { ttl: 3600 } })).toBe(3600);
    expect(recordTtl({ rrset: { ttl: null } })).toBeNull();
    expect(recordTtl(null)).toBeNull();
  });
});

describe('A records at the provider', () => {
  const config = { provider: 'hetzner' as const, token: 't', zone: 'example.org' };
  const answer = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  let fetchSpy: ReturnType<typeof spyOn> | undefined;
  afterEach(() => fetchSpy?.mockRestore());

  test('setA creates the record with the given TTL, default 300', async () => {
    const ttls: number[] = [];
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(((
      _url: unknown,
      init?: RequestInit
    ) => {
      ttls.push(JSON.parse(String(init?.body)).ttl);
      return answer(201, {});
    }) as never);
    await DnsService.setA(config, 'qube', '198.51.100.1', 3600);
    await DnsService.setA(config, 'qube', ['198.51.100.1']);
    expect(ttls).toEqual([3600, 300]);
  });

  test('getA reads values and TTL, a missing record is null', async () => {
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementationOnce((() =>
      answer(200, { rrset: { ttl: 60, records: [{ value: '198.51.100.1' }] } })) as never);
    expect(await DnsService.getA(config, 'qube')).toEqual({ values: ['198.51.100.1'], ttl: 60 });
    fetchSpy.mockImplementationOnce((() => answer(404, { error: { message: 'no' } })) as never);
    expect(await DnsService.getA(config, 'qube')).toBeNull();
  });
});

describe('resolveIpv4', () => {
  test('the addresses of the resolver', async () => {
    expect(await resolveIpv4('a.example.org', async () => ['198.51.100.1'])).toEqual([
      '198.51.100.1',
    ]);
  });

  test('an error or a timeout is no address', async () => {
    const failing = async () => {
      throw new Error('ENOTFOUND');
    };
    expect(await resolveIpv4('a.example.org', failing)).toEqual([]);
    const hanging = () => new Promise<string[]>(() => {});
    expect(await resolveIpv4('a.example.org', hanging, 10)).toEqual([]);
  });
});
