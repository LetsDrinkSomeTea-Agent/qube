import { describe, expect, spyOn, test } from 'bun:test';
import type { DnsProvider } from '../../utils/dns';
import {
  domainRecordNames,
  domainRequest,
  managedAfter,
  planDomainRecords,
  pointRecords,
  releaseRecords,
  resolveVpsAddress,
} from './domain-records';
import type { PreviousRecord } from './store';

const dns: DnsProvider = { provider: 'hetzner', token: 't', zone: 'example.org' };
const VPS = '203.0.113.10';

/** In-memory DNS zone with the three calls of DnsService; `failOn` makes setA fail for a name. */
function fakeZone(initial: Record<string, string[]>, failOn?: string) {
  const zone = new Map(Object.entries(initial));
  return {
    zone,
    api: {
      getA: async (_c: DnsProvider, name: string) => zone.get(name) ?? null,
      setA: async (_c: DnsProvider, name: string, ips: string | readonly string[]) => {
        if (name === failOn) throw new Error('boom');
        zone.set(name, [ips].flat());
      },
      deleteA: async (_c: DnsProvider, name: string) => void zone.delete(name),
    },
  };
}

describe('domainRecordNames', () => {
  test('DOMAIN and *.DOMAIN relative to the zone', () => {
    expect(domainRecordNames('qube-test.example.org', 'example.org')).toEqual([
      'qube-test',
      '*.qube-test',
    ]);
    expect(domainRecordNames('Qube.Example.org', 'example.org')).toEqual(['qube', '*.qube']);
  });

  test('zone apex uses @ and *', () => {
    expect(domainRecordNames('example.org', 'example.org')).toEqual(['@', '*']);
  });

  test('null without DOMAIN, zone or inside the zone', () => {
    expect(domainRecordNames(null, 'example.org')).toBeNull();
    expect(domainRecordNames('qube.example.org', null)).toBeNull();
    expect(domainRecordNames('qube.other.net', 'example.org')).toBeNull();
  });
});

describe('domainRequest', () => {
  const ready = {
    pointDomain: true,
    dnsAvailable: true,
    web: 'dnat' as const,
    names: ['qube', '*.qube'],
    vpsAddress: VPS,
  };

  test('point when asked for and everything is there', () => {
    expect(domainRequest(ready)).toBe('point');
    expect(domainRequest({ ...ready, web: 'proxy' })).toBe('point');
  });

  test('keep when not asked, or not possible', () => {
    expect(domainRequest({ ...ready, pointDomain: undefined })).toBe('keep');
    expect(domainRequest({ ...ready, web: 'off' })).toBe('keep');
    expect(domainRequest({ ...ready, names: null })).toBe('keep');
    expect(domainRequest({ ...ready, vpsAddress: null })).toBe('keep');
    expect(domainRequest({ ...ready, dnsAvailable: false })).toBe('keep');
  });

  test('restore only when explicitly false (and DNS automation is there to do it)', () => {
    expect(domainRequest({ ...ready, pointDomain: false })).toBe('restore');
    expect(domainRequest({ ...ready, pointDomain: false, web: 'off' })).toBe('restore');
    expect(domainRequest({ ...ready, pointDomain: false, dnsAvailable: false })).toBe('keep');
  });
});

describe('planDomainRecords', () => {
  const names = ['qube', '*.qube'];
  const managed: PreviousRecord[] = [
    { name: 'qube', values: ['198.51.100.1'] },
    { name: '*.qube', values: [] },
  ];

  test('first point: both names, nothing managed yet', () => {
    expect(planDomainRecords('point', names, [])).toEqual({
      point: names,
      release: [],
      retain: [],
    });
  });

  test('second point keeps the backup of what is managed', () => {
    expect(planDomainRecords('point', names, managed)).toEqual({
      point: names,
      release: [],
      retain: managed,
    });
  });

  test('DOMAIN changed: the old names are released, the new ones pointed', () => {
    const plan = planDomainRecords('point', ['neu', '*.neu'], managed);
    expect(plan.point).toEqual(['neu', '*.neu']);
    expect(plan.release).toEqual(managed);
    expect(plan.retain).toEqual([]);
  });

  test('restore releases everything managed, keep touches nothing', () => {
    expect(planDomainRecords('restore', [], managed)).toEqual({
      point: [],
      release: managed,
      retain: [],
    });
    expect(planDomainRecords('keep', names, managed)).toEqual({
      point: [],
      release: [],
      retain: managed,
    });
  });
});

describe('managedAfter', () => {
  test('new names back up what was there, a missing record is empty', () => {
    const plan = planDomainRecords('point', ['qube', '*.qube'], []);
    expect(managedAfter(plan, { qube: ['198.51.100.1', '198.51.100.2'] })).toEqual([
      { name: 'qube', values: ['198.51.100.1', '198.51.100.2'] },
      { name: '*.qube', values: [] },
    ]);
  });

  test('a retained backup is not replaced by the current (VPS) values', () => {
    const managed = [{ name: 'qube', values: ['198.51.100.1'] }];
    const plan = planDomainRecords('point', ['qube', '*.qube'], managed);
    expect(managedAfter(plan, { qube: [VPS], '*.qube': ['198.51.100.9'] })).toEqual([
      { name: 'qube', values: ['198.51.100.1'] },
      { name: '*.qube', values: ['198.51.100.9'] },
    ]);
  });
});

describe('pointRecords and releaseRecords', () => {
  const names = ['qube', '*.qube'];

  test('points both names, backs up the old values, and a restore puts them back', async () => {
    const { zone, api } = fakeZone({ qube: ['198.51.100.1', '198.51.100.2'] });
    const applied = await pointRecords(dns, planDomainRecords('point', names, []), VPS, api);
    expect(zone.get('qube')).toEqual([VPS]);
    expect(zone.get('*.qube')).toEqual([VPS]);
    expect(applied.managed).toEqual([
      { name: 'qube', values: ['198.51.100.1', '198.51.100.2'] },
      { name: '*.qube', values: [] },
    ]);

    await releaseRecords(dns, applied.managed, api);
    expect(zone.get('qube')).toEqual(['198.51.100.1', '198.51.100.2']);
    expect(zone.has('*.qube')).toBe(false);
  });

  test('a second point does not overwrite the backup with the VPS address', async () => {
    const { api } = fakeZone({ qube: ['198.51.100.1'] });
    const first = await pointRecords(dns, planDomainRecords('point', names, []), VPS, api);
    const second = await pointRecords(
      dns,
      planDomainRecords('point', names, first.managed),
      '203.0.113.20',
      api
    );
    expect(second.managed).toEqual(first.managed);
  });

  test('a failure puts back what was changed and nothing stays managed', async () => {
    const { zone, api } = fakeZone({ qube: ['198.51.100.1'] }, '*.qube');
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    await expect(
      pointRecords(dns, planDomainRecords('point', names, []), VPS, api)
    ).rejects.toThrow('boom');
    expect(zone.get('qube')).toEqual(['198.51.100.1']);
    expect(zone.has('*.qube')).toBe(false);
    warn.mockRestore();
  });

  test('undo (a save that fails later) restores the same way', async () => {
    const { zone, api } = fakeZone({ qube: ['198.51.100.1'] });
    const applied = await pointRecords(dns, planDomainRecords('point', names, []), VPS, api);
    await applied.undo();
    expect(zone.get('qube')).toEqual(['198.51.100.1']);
    expect(zone.has('*.qube')).toBe(false);
  });

  test('nothing to point (keep/restore): no DNS call, managed stays as planned', async () => {
    const { zone, api } = fakeZone({ qube: ['x'] });
    const managed = [{ name: 'qube', values: ['y'] }];
    const applied = await pointRecords(dns, planDomainRecords('keep', names, managed), null, api);
    expect(applied.managed).toEqual(managed);
    expect(zone.get('qube')).toEqual(['x']);
  });

  test('release logs a failing record and carries on with the next', async () => {
    const { zone, api } = fakeZone({ a: [VPS], b: [VPS] }, 'a');
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const info = spyOn(console, 'info').mockImplementation(() => {});
    await releaseRecords(
      dns,
      [
        { name: 'a', values: ['198.51.100.1'] },
        { name: 'b', values: [] },
      ],
      api
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('A record a was not restored');
    expect(zone.has('b')).toBe(false);
    warn.mockRestore();
    info.mockRestore();
  });

  test('release without DNS automation only logs', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    await releaseRecords(null, [{ name: 'a', values: ['198.51.100.1'] }]);
    expect(String(warn.mock.calls[0]![0])).toContain('198.51.100.1');
    warn.mockRestore();
  });
});

describe('resolveVpsAddress', () => {
  test('an IPv4 host is used as it is, a name is resolved (first address)', async () => {
    const never = async () => {
      throw new Error('must not resolve');
    };
    expect(await resolveVpsAddress(VPS, never)).toBe(VPS);
    expect(await resolveVpsAddress('vps.example.org', async () => ['198.51.100.1', VPS])).toBe(
      '198.51.100.1'
    );
  });

  test('null when the name does not resolve', async () => {
    expect(await resolveVpsAddress('vps.example.org', async () => [])).toBeNull();
  });
});
