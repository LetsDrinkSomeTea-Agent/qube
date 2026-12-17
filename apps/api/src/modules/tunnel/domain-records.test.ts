import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DnsProvider, RecordSet } from '../../utils/dns';
import { readBackup, writeBackup, type BackupEntry } from './dns-backup';
import {
  applyDomainRequest,
  domainRecordNames,
  domainRequest,
  resolveVpsAddress,
  settleBackup,
} from './domain-records';
import type { RecordKey } from './store';

const dns: DnsProvider = { provider: 'hetzner', token: 't', zone: 'example.org' };
const VPS = '203.0.113.10';

/**
 * In-memory DNS zone with the three calls of DnsService. Names in `failing` make setA fail;
 * `beforeSet` runs at the start of every setA (to look at the state at that moment).
 */
function fakeZone(initial: Record<string, string[]>, ttl: number | null = 3600) {
  const zone = new Map<string, RecordSet>(
    Object.entries(initial).map(([name, values]) => [name, { values, ttl }])
  );
  const fake = {
    zone,
    failing: new Set<string>(),
    beforeSet: async () => {},
    api: {
      getA: async (_c: DnsProvider, name: string) => zone.get(name) ?? null,
      setA: async (_c: DnsProvider, name: string, ips: string | readonly string[], ttl = 300) => {
        await fake.beforeSet();
        if (fake.failing.has(name)) throw new Error('boom');
        zone.set(name, { values: [ips].flat(), ttl: zone.get(name)?.ttl ?? ttl });
      },
      deleteA: async (_c: DnsProvider, name: string) => {
        if (fake.failing.has(name)) throw new Error('boom');
        zone.delete(name);
      },
    },
  };
  return fake;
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
    hasManaged: false,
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

  test('web off in the new code takes managed records back, without any it changes nothing', () => {
    expect(domainRequest({ ...ready, web: 'off', hasManaged: true })).toBe('restore');
    expect(domainRequest({ ...ready, web: 'off', pointDomain: undefined, hasManaged: true })).toBe(
      'restore'
    );
    expect(domainRequest({ ...ready, web: 'off', hasManaged: false })).toBe('keep');
    expect(domainRequest({ ...ready, web: 'off', hasManaged: true, dnsAvailable: false })).toBe(
      'keep'
    );
  });

  test('restore only when explicitly false (and DNS automation is there to do it)', () => {
    expect(domainRequest({ ...ready, pointDomain: false })).toBe('restore');
    expect(domainRequest({ ...ready, pointDomain: false, web: 'off' })).toBe('restore');
    expect(domainRequest({ ...ready, pointDomain: false, dnsAvailable: false })).toBe('keep');
  });
});

const keys = (...names: string[]): RecordKey[] => names.map((name) => ({ zone: dns.zone, name }));
const at = (dir: string) => join(dir, 'dns-backup.json');

describe('records over a connection', () => {
  const names = ['qube', '*.qube'];
  const OLD = ['198.51.100.1', '198.51.100.2'];
  let dir: string;
  let warn: ReturnType<typeof spyOn>;
  let info: ReturnType<typeof spyOn>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'qube-dns-'));
    warn = spyOn(console, 'warn').mockImplementation(() => {});
    info = spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(async () => {
    warn.mockRestore();
    info.mockRestore();
    await rm(dir, { recursive: true, force: true });
  });

  const point = (
    fake: ReturnType<typeof fakeZone>,
    managed: RecordKey[] = [],
    provider: DnsProvider = dns
  ) =>
    applyDomainRequest({
      dns: provider,
      request: 'point',
      names,
      vpsAddress: VPS,
      managed,
      dir,
      api: fake.api,
    });
  const settle = (fake: ReturnType<typeof fakeZone>, managed: RecordKey[] = []) =>
    settleBackup(dns, managed, dir, fake.api);
  const backupOf = () => readBackup(dir);

  test('first connect: backs up values and TTL, points both records, both are managed', async () => {
    const fake = fakeZone({ qube: OLD });
    const applied = await point(fake);
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
    expect(fake.zone.get('*.qube')?.values).toEqual([VPS]);
    expect(applied.managed).toEqual(keys(...names));
    expect(await backupOf()).toEqual([
      { zone: 'example.org', name: 'qube', values: OLD, ttl: 3600 },
      { zone: 'example.org', name: '*.qube', values: [] },
    ]);
  });

  test('the backup is on disk before the first record changes (write-ahead)', async () => {
    const fake = fakeZone({ qube: OLD });
    const seen: BackupEntry[][] = [];
    fake.beforeSet = async () => void seen.push(await backupOf());
    await point(fake);
    expect(seen[0]?.map((e) => e.name)).toEqual(names);
    expect(seen[0]?.[0]?.values).toEqual(OLD);
  });

  test('a second save keeps the backup instead of saving the VPS address', async () => {
    const fake = fakeZone({ qube: OLD });
    const first = await point(fake);
    const saved = await backupOf();
    const second = await applyDomainRequest({
      dns,
      request: 'point',
      names,
      vpsAddress: '203.0.113.20',
      managed: first.managed,
      dir,
      api: fake.api,
    });
    expect(await backupOf()).toEqual(saved);
    expect(second.managed).toEqual(first.managed);
    expect(fake.zone.get('qube')?.values).toEqual(['203.0.113.20']);
  });

  test('keep leaves managed records and backup alone, restore unmanages them all', async () => {
    const fake = fakeZone({ qube: OLD });
    const { managed } = await point(fake);
    const base = { dns, names, vpsAddress: VPS, managed, dir, api: fake.api };
    expect((await applyDomainRequest({ ...base, request: 'keep' })).managed).toEqual(managed);
    expect((await applyDomainRequest({ ...base, request: 'restore' })).managed).toEqual([]);
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
  });

  test('disconnect: the old values and TTL are back and the entries are gone', async () => {
    const fake = fakeZone({ qube: OLD });
    await point(fake);
    await settle(fake);
    expect(fake.zone.get('qube')).toEqual({ values: OLD, ttl: 3600 });
    expect(fake.zone.has('*.qube')).toBe(false);
    expect(await backupOf()).toEqual([]);
  });

  test('managed records are not touched by settling', async () => {
    const fake = fakeZone({ qube: OLD });
    const { managed } = await point(fake);
    await settle(fake, managed);
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
    expect(await backupOf()).toHaveLength(2);
  });

  test('disconnect with a failure keeps that entry, the next settling puts it back', async () => {
    const fake = fakeZone({ qube: OLD });
    await point(fake);
    fake.failing.add('qube');
    await settle(fake);
    expect(fake.zone.has('*.qube')).toBe(false);
    expect((await backupOf()).map((e) => e.name)).toEqual(['qube']);
    expect(String(warn.mock.calls[0]![0])).toContain('A record qube');

    fake.failing.clear();
    await settle(fake);
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(await backupOf()).toEqual([]);
  });

  test('a save after a failed disconnect points again with the old backup, not the VPS address', async () => {
    const fake = fakeZone({ qube: OLD });
    await point(fake);
    fake.failing.add('qube');
    await settle(fake);
    fake.failing.clear();
    const applied = await point(fake);
    expect(applied.managed).toEqual(keys(...names));
    expect((await backupOf()).find((e) => e.name === 'qube')?.values).toEqual(OLD);
  });

  test('without DNS automation entries stay and are logged', async () => {
    const fake = fakeZone({ qube: OLD });
    await point(fake);
    await settleBackup(null, [], dir, fake.api);
    expect(await backupOf()).toHaveLength(2);
    expect(String(warn.mock.calls[0]![0])).toContain('198.51.100.1');
  });

  test('a failing setA rolls back what changed; the backup stays and is cleaned up later', async () => {
    const fake = fakeZone({ qube: OLD });
    fake.failing.add('*.qube');
    await expect(point(fake)).rejects.toThrow('boom');
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(fake.zone.has('*.qube')).toBe(false);
    expect(await backupOf()).toHaveLength(2);

    fake.failing.clear();
    await settle(fake);
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(await backupOf()).toEqual([]);
  });

  test('undo (a save that fails later) restores the records and keeps the backup', async () => {
    const fake = fakeZone({ qube: OLD });
    const applied = await point(fake);
    await applied.undo();
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(fake.zone.has('*.qube')).toBe(false);
    expect(await backupOf()).toHaveLength(2);
  });

  test('a second save that fails later rolls back to the VPS address of the first, not the backup', async () => {
    const fake = fakeZone({ qube: OLD });
    const first = await point(fake);
    const second = await applyDomainRequest({
      dns,
      request: 'point',
      names,
      vpsAddress: '203.0.113.20',
      managed: first.managed,
      dir,
      api: fake.api,
    });
    await second.undo();
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
  });

  test('crash after the backup, before any change: the next settling changes nothing and cleans up', async () => {
    const fake = fakeZone({ qube: OLD });
    await writeBackup(dir, [
      { zone: 'example.org', name: 'qube', values: OLD, ttl: 3600 },
      { zone: 'example.org', name: '*.qube', values: [] },
    ]);
    await settle(fake);
    expect(fake.zone.get('qube')).toEqual({ values: OLD, ttl: 3600 });
    expect(fake.zone.has('*.qube')).toBe(false);
    expect(await backupOf()).toEqual([]);
  });

  test('crash after the first change: the next settling puts both back', async () => {
    const fake = fakeZone({ qube: OLD });
    fake.beforeSet = async () => {
      if (fake.zone.get('qube')?.values[0] === VPS) throw new Error('crash');
    };
    await expect(point(fake)).rejects.toThrow();
    // the process is gone here, so neither the rollback nor tunnel.json happened
    fake.zone.set('qube', { values: [VPS], ttl: 3600 });
    fake.zone.set('*.qube', { values: [VPS], ttl: 300 });
    fake.beforeSet = async () => {};
    await settle(fake);
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(fake.zone.has('*.qube')).toBe(false);
  });

  test('a record that already points to the VPS is not backed up, managed or touched later', async () => {
    const fake = fakeZone({ qube: [VPS], '*.qube': OLD });
    const applied = await point(fake);
    expect(applied.managed).toEqual(keys('*.qube'));
    expect((await backupOf()).map((e) => e.name)).toEqual(['*.qube']);
    expect(String(warn.mock.calls[0]![0])).toContain('not set by qube');

    await settle(fake);
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
    expect(fake.zone.get('*.qube')?.values).toEqual(OLD);
  });

  test('another zone: the entry is kept with a warning, a new one is made for the new zone', async () => {
    const fake = fakeZone({ qube: [VPS] });
    await writeBackup(dir, [{ zone: 'old.net', name: 'qube', values: OLD }]);
    await settle(fake);
    expect(fake.zone.get('qube')?.values).toEqual([VPS]);
    expect(await backupOf()).toEqual([{ zone: 'old.net', name: 'qube', values: OLD }]);
    expect(String(warn.mock.calls[0]![0])).toContain("zone 'old.net'");

    const other = fakeZone({ qube: ['198.51.100.9'] });
    await point(other);
    const entries = await backupOf();
    expect(entries.find((e) => e.zone === 'example.org' && e.name === 'qube')?.values).toEqual([
      '198.51.100.9',
    ]);
    expect(entries.find((e) => e.zone === 'old.net')?.values).toEqual(OLD);
  });

  test('a removed record comes back with the saved TTL, without one with the default', async () => {
    const calls: unknown[][] = [];
    const fake = fakeZone({});
    const api = {
      ...fake.api,
      setA: async (...args: Parameters<typeof fake.api.setA>) => void calls.push(args.slice(1)),
    };
    await writeBackup(dir, [
      { zone: 'example.org', name: 'a', values: OLD, ttl: 3600 },
      { zone: 'example.org', name: 'b', values: ['198.51.100.3'] },
    ]);
    await settleBackup(dns, [], dir, api);
    expect(calls).toEqual([
      ['a', OLD, 3600],
      ['b', ['198.51.100.3'], undefined],
    ]);
  });

  test('an unreadable backup stops a save before any record changes; settling only logs', async () => {
    const fake = fakeZone({ qube: OLD });
    await writeFile(at(dir), '{broken');
    await expect(point(fake)).rejects.toThrow('is invalid');
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    await settle(fake);
    expect(await readFile(at(dir), 'utf8')).toBe('{broken');
  });

  test('nothing to point without DNS automation or address: nothing is touched', async () => {
    const fake = fakeZone({ qube: OLD });
    const base = { request: 'point' as const, names, managed: keys('x'), dir, api: fake.api };
    expect(await applyDomainRequest({ ...base, dns: null, vpsAddress: VPS })).toMatchObject({
      managed: keys('x'),
    });
    expect(await applyDomainRequest({ ...base, dns, vpsAddress: null })).toMatchObject({
      managed: keys('x'),
    });
    expect(fake.zone.get('qube')?.values).toEqual(OLD);
    expect(await backupOf()).toEqual([]);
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
