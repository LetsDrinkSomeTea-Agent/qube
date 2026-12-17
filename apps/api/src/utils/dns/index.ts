type Env = Record<string, string | undefined>;

const HETZNER_API = 'https://api.hetzner.cloud/v1';
const SRV_TTL = 300;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * SRV records for games that support them (Minecraft Java): players type `<server>.<DOMAIN>`
 * without a port, the record points to QUBE_GAME_HOST and the server's port.
 * Only Hetzner DNS (Cloud API, zones/RRsets) for now.
 */
export interface DnsConfig {
  provider: 'hetzner';
  token: string;
  /** Zone at the provider, e.g. example.org; DOMAIN must lie inside it. */
  zone: string;
  /** Target host name of the records (QUBE_GAME_HOST); SRV targets cannot be IP addresses. */
  target: string;
}

/** Null when QUBE_DNS_PROVIDER is not set; throws when it is set but incomplete. */
export function readDnsConfig(env: Env = process.env): DnsConfig | null {
  const provider = env.QUBE_DNS_PROVIDER?.trim();
  if (!provider) return null;
  if (provider !== 'hetzner')
    throw new Error(`QUBE_DNS_PROVIDER: only 'hetzner' is supported, got '${provider}'`);
  const token = env.HETZNER_API_TOKEN?.trim();
  const zone = env.QUBE_DNS_ZONE?.trim().replace(/\.$/, '');
  const target = env.QUBE_GAME_HOST?.trim().replace(/\.$/, '');
  if (!token) throw new Error('QUBE_DNS_PROVIDER=hetzner needs HETZNER_API_TOKEN');
  if (!zone) throw new Error('QUBE_DNS_PROVIDER needs QUBE_DNS_ZONE (e.g. example.org)');
  if (!target || IPV4.test(target)) {
    throw new Error(
      'QUBE_DNS_PROVIDER needs QUBE_GAME_HOST as a host name (SRV records cannot point to an IP)'
    );
  }
  return { provider, token, zone, target };
}

/** Record name relative to the zone, e.g. `_minecraft._tcp.survival.qube`; null when the domain is outside the zone. */
export function srvRecordName(params: {
  service: string;
  protocol: 'tcp' | 'udp';
  domain: string;
  zone: string;
}): string | null {
  const { service, protocol, domain, zone } = params;
  if (!domain.endsWith(`.${zone}`)) return null;
  const relative = domain.slice(0, -(zone.length + 1));
  return `_${service}._${protocol}.${relative}`;
}

/** Record data: priority 0, weight 5, port, target (fully qualified). */
export function srvValue(port: number, target: string): string {
  return `0 5 ${port} ${target}.`;
}

async function hetznerRequest(config: DnsConfig, method: string, path: string, body?: unknown) {
  const response = await fetch(`${HETZNER_API}/zones/${encodeURIComponent(config.zone)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return { ok: true as const, code: null };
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

export const DnsService = {
  /** Creates the SRV record or replaces its data. */
  async setSrv(config: DnsConfig, name: string, port: number): Promise<void> {
    const records = [{ value: srvValue(port, config.target) }];
    const created = await hetznerRequest(config, 'POST', '/rrsets', {
      name,
      type: 'SRV',
      ttl: SRV_TTL,
      records,
    });
    if (created.ok) return;
    if (created.code === 'uniqueness_error') {
      const set = await hetznerRequest(config, 'POST', `/rrsets/${name}/SRV/actions/set_records`, {
        records,
      });
      if (set.ok) return;
      throw new Error(`DNS: updating SRV ${name} failed (${set.status} ${set.message})`);
    }
    throw new Error(`DNS: creating SRV ${name} failed (${created.status} ${created.message})`);
  },

  /** Removes the SRV record; an already missing record is fine. */
  async deleteSrv(config: DnsConfig, name: string): Promise<void> {
    const deleted = await hetznerRequest(config, 'DELETE', `/rrsets/${name}/SRV`);
    if (!deleted.ok && deleted.status !== 404) {
      throw new Error(`DNS: deleting SRV ${name} failed (${deleted.status} ${deleted.message})`);
    }
  },
};
