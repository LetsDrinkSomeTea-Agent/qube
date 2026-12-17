import { resolve4 } from 'node:dns/promises';
import { getSavedTunnel, type ActiveTunnel } from '../../modules/tunnel/store';
import { effectiveGameHost } from '../tunnel';

type Env = Record<string, string | undefined>;

const HETZNER_API = 'https://api.hetzner.cloud/v1';
const SRV_TTL = 300;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const A_TTL = 300;

export function isIpv4(host: string): boolean {
  return IPV4.test(host);
}

/** Hetzner DNS access: what is needed to create any record. */
export interface DnsProvider {
  provider: 'hetzner';
  token: string;
  /** Zone at the provider, e.g. example.org; DOMAIN must lie inside it. */
  zone: string;
}

/**
 * SRV records for games that support them (Minecraft Java): players type `<server>.<DOMAIN>`
 * without a port, the record points to the game host and the server's port.
 * Only Hetzner DNS (Cloud API, zones/RRsets) for now.
 */
export interface DnsConfig extends DnsProvider {
  /** Target host name of the records (the game host); SRV targets cannot be IP addresses. */
  target: string;
}

/** Null when QUBE_DNS_PROVIDER is not set; throws when it is set but incomplete. */
export function readDnsProvider(env: Env = process.env): DnsProvider | null {
  const provider = env.QUBE_DNS_PROVIDER?.trim();
  if (!provider) return null;
  if (provider !== 'hetzner')
    throw new Error(`QUBE_DNS_PROVIDER: only 'hetzner' is supported, got '${provider}'`);
  const token = env.HETZNER_API_TOKEN?.trim();
  const zone = env.QUBE_DNS_ZONE?.trim().replace(/\.$/, '');
  if (!token) throw new Error('QUBE_DNS_PROVIDER=hetzner needs HETZNER_API_TOKEN');
  if (!zone) throw new Error('QUBE_DNS_PROVIDER needs QUBE_DNS_ZONE (e.g. example.org)');
  return { provider, token, zone };
}

/**
 * SRV records are on with a DNS provider and a game host that is a host name: the one of the
 * saved tunnel, else QUBE_GAME_HOST. Without a host or with an IP address they are simply off.
 */
export function readDnsConfig(
  env: Env = process.env,
  saved: ActiveTunnel | null = getSavedTunnel()
): DnsConfig | null {
  const provider = readDnsProvider(env);
  if (!provider) return null;
  const host = saved ? effectiveGameHost(saved) : env.QUBE_GAME_HOST;
  const target = host?.trim().replace(/\.$/, '');
  if (!target || isIpv4(target)) return null;
  return { ...provider, target };
}

/** Host name relative to the zone (`@` for the zone itself); null when it lies outside the zone. */
export function relativeRecordName(host: string, zone: string): string | null {
  if (host === zone) return '@';
  return host.endsWith(`.${zone}`) ? host.slice(0, -(zone.length + 1)) : null;
}

/** Record name relative to the zone, e.g. `_minecraft._tcp.survival.qube`; null when the domain is outside the zone. */
export function srvRecordName(params: {
  service: string;
  protocol: 'tcp' | 'udp';
  domain: string;
  zone: string;
}): string | null {
  const { service, protocol, domain, zone } = params;
  const relative = relativeRecordName(domain, zone);
  return relative && relative !== '@' ? `_${service}._${protocol}.${relative}` : null;
}

/** Record data: priority 0, weight 5, port, target (fully qualified). */
export function srvValue(port: number, target: string): string {
  return `0 5 ${port} ${target}.`;
}

/** Record name for the URL path; the Hetzner API wants `*` (wildcard) and `@` (apex) literally, not as %2A / %40. */
export const pathSegment = (name: string) =>
  encodeURIComponent(name).replaceAll('%2A', '*').replaceAll('%40', '@');

async function hetznerRequest(config: DnsProvider, method: string, path: string, body?: unknown) {
  const response = await fetch(`${HETZNER_API}/zones/${encodeURIComponent(config.zone)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) {
    return {
      ok: true as const,
      code: null,
      body: (await response.json().catch(() => null)) as unknown,
    };
  }
  const error = (
    (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null
  )?.error;
  return {
    ok: false as const,
    status: response.status,
    code: error?.code ?? null,
    message: error?.message ?? '',
  };
}

type RecordType = 'SRV' | 'A';

/** Creates the record set or replaces its data. */
async function setRecord(
  config: DnsProvider,
  params: { name: string; type: RecordType; ttl: number; values: readonly string[] }
): Promise<void> {
  const { name, type, ttl, values } = params;
  const records = values.map((value) => ({ value }));
  const created = await hetznerRequest(config, 'POST', '/rrsets', { name, type, ttl, records });
  if (created.ok) return;
  if (created.code === 'uniqueness_error') {
    const set = await hetznerRequest(
      config,
      'POST',
      `/rrsets/${pathSegment(name)}/${type}/actions/set_records`,
      {
        records,
      }
    );
    if (set.ok) return;
    throw new Error(`DNS: updating ${type} ${name} failed (${set.status} ${set.message})`);
  }
  throw new Error(`DNS: creating ${type} ${name} failed (${created.status} ${created.message})`);
}

/** A record set as read: its values and TTL (null = the zone default). */
export interface RecordSet {
  values: string[];
  ttl: number | null;
}

/** The record set; null when there is none. */
async function readRecord(
  config: DnsProvider,
  name: string,
  type: RecordType
): Promise<RecordSet | null> {
  const response = await hetznerRequest(config, 'GET', `/rrsets/${pathSegment(name)}/${type}`);
  if (response.ok) return { values: recordValues(response.body), ttl: recordTtl(response.body) };
  if (response.status === 404) return null;
  throw new Error(`DNS: reading ${type} ${name} failed (${response.status} ${response.message})`);
}

/** The values of a Hetzner `{ rrset: { records: [{ value }] } }` answer. */
export function recordValues(body: unknown): string[] {
  const records = (body as { rrset?: { records?: { value?: unknown }[] } } | null)?.rrset?.records;
  return (records ?? []).flatMap((r) => (typeof r.value === 'string' ? [r.value] : []));
}

/** The TTL of a Hetzner `{ rrset: { ttl } }` answer; null when it has none (zone default). */
export function recordTtl(body: unknown): number | null {
  const ttl = (body as { rrset?: { ttl?: unknown } } | null)?.rrset?.ttl;
  return typeof ttl === 'number' ? ttl : null;
}

/** Removes the record set; an already missing one is fine. */
async function deleteRecord(config: DnsProvider, name: string, type: RecordType): Promise<void> {
  const deleted = await hetznerRequest(config, 'DELETE', `/rrsets/${pathSegment(name)}/${type}`);
  if (!deleted.ok && deleted.status !== 404) {
    throw new Error(`DNS: deleting ${type} ${name} failed (${deleted.status} ${deleted.message})`);
  }
}

export const DnsService = {
  /** Creates the SRV record or replaces its data. */
  setSrv: (config: DnsConfig, name: string, port: number) =>
    setRecord(config, { name, type: 'SRV', ttl: SRV_TTL, values: [srvValue(port, config.target)] }),

  /** Removes the SRV record; an already missing record is fine. */
  deleteSrv: (config: DnsProvider, name: string) => deleteRecord(config, name, 'SRV'),

  /**
   * Creates the A record (name relative to the zone) or replaces its address(es). The TTL only
   * applies to a newly created record, an existing one keeps its TTL.
   */
  setA: (config: DnsProvider, name: string, ips: string | readonly string[], ttl = A_TTL) =>
    setRecord(config, { name, type: 'A', ttl, values: [ips].flat() }),

  /** Addresses and TTL of the A record (name relative to the zone); null when there is none. */
  getA: (config: DnsProvider, name: string) => readRecord(config, name, 'A'),

  /** Removes the A record; an already missing record is fine. */
  deleteA: (config: DnsProvider, name: string) => deleteRecord(config, name, 'A'),
};

const LOOKUP_TIMEOUT_MS = 3000;

/** IPv4 addresses of a host name; empty when it does not resolve (or not within the timeout). */
export async function resolveIpv4(
  host: string,
  resolve: (host: string) => Promise<string[]> = resolve4,
  timeoutMs = LOOKUP_TIMEOUT_MS
): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<string[]>((done) => {
    timer = setTimeout(() => done([]), timeoutMs);
  });
  try {
    return await Promise.race([resolve(host).catch(() => []), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
