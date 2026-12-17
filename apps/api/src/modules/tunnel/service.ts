import { status } from 'elysia';
import { DnsService, isIpv4, readDnsProvider, type DnsProvider } from '../../utils/dns';
import { getRootDomain, SRV_LABEL } from '../../utils/connection';
import { effectiveGameHost, readTunnelConfig, readTunnelSubnet } from '../../utils/tunnel';
import { decodeConnectionCode } from '../../utils/tunnel/code';
import { docker, NetworkService } from '../container/service';
import { importLegacyRecords } from './dns-backup';
import {
  applyDomainRequest,
  domainRecordNames,
  domainRequest,
  resolveVpsAddress,
  settleBackup,
} from './domain-records';
import type { TunnelModel } from './model';
import { parseGameHost, planGameHost } from './plan';
import {
  ensureSidecar,
  inspectSidecar,
  listServerFacts,
  readHandshake,
  readSidecarLog,
  removeSidecar,
} from './sidecar';
import { planSrvRetarget, srvServerOf, srvTargetOf, type SrvServer } from './srv-retarget';
import {
  findServersOutside,
  tunnelState,
  vpsSetupCommand,
  webFields,
  type ContainerCondition,
} from './status';
import {
  getSavedTunnel,
  loadSavedTunnel,
  readConfigDir,
  removeSavedTunnel,
  saveTunnel,
  type ActiveTunnel,
  type RecordKey,
} from './store';

const BUSY_MESSAGE = 'The tunnel is being changed right now. Try again in a moment.';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Last failure to set the container up; cleared by the next success. Shown while the container is missing. */
let setupError: string | null = null;
let busy = false;

/** One change at a time (PUT, DELETE, startup): they all work on the same container and file. */
async function exclusively<T>(task: () => Promise<T>): Promise<T> {
  if (busy) throw status(409, BUSY_MESSAGE);
  busy = true;
  try {
    return await task();
  } finally {
    busy = false;
  }
}

/** Tunnel network and container for the saved tunnel; a failure is remembered for the status. */
async function applySidecar(tunnel: ActiveTunnel): Promise<void> {
  try {
    const config = readTunnelConfig(process.env, tunnel)!;
    await NetworkService.ensureTunnelNetwork(config);
    await ensureSidecar(tunnel, config.subnet);
    setupError = null;
  } catch (error) {
    setupError = messageOf(error);
    console.error(`Tunnel: setting up the container failed: ${setupError}`);
  }
}

/** The zone DNS automation is configured for; empty when it is off or incomplete. */
function configuredZone(): string {
  try {
    return readDnsProvider()?.zone ?? '';
  } catch {
    return '';
  }
}

/**
 * Puts the backed-up A records back that are not managed (any more); see settleBackup. Runs at
 * startup and after every save and disconnect, so a failed put back is retried.
 */
async function settleRecords(managed: RecordKey[]): Promise<void> {
  try {
    await settleBackup(readDnsProvider(), managed, readConfigDir());
  } catch (error) {
    console.warn(`DNS: old A records were not put back: ${messageOf(error)}`);
  }
}

/** Best effort: a record left behind only points to the VPS, a tunnel change must not fail for it. */
async function deleteRecord(provider: DnsProvider | null, name: string | null): Promise<void> {
  if (!name) return;
  try {
    if (!provider) throw new Error('DNS automation is not configured any more');
    await DnsService.deleteA(provider, name);
    console.info(`DNS: removed A ${name}`);
  } catch (error) {
    console.warn(`DNS: A record ${name} was not removed, delete it by hand: ${messageOf(error)}`);
  }
}

/** Puts the A record back as it was before a failed save: the old address, or gone if it is new. */
async function restoreRecord(
  provider: DnsProvider,
  record: { name: string },
  previous: ActiveTunnel | null
): Promise<void> {
  try {
    if (previous?.dnsRecord === record.name && isIpv4(previous.connection.host)) {
      await DnsService.setA(provider, record.name, previous.connection.host);
    } else {
      await DnsService.deleteA(provider, record.name);
    }
  } catch (error) {
    console.warn(`DNS: A record ${record.name} could not be rolled back: ${messageOf(error)}`);
  }
}

async function listSrvServers(): Promise<SrvServer[]> {
  const containers = await docker.listContainers({ all: true, filters: { label: [SRV_LABEL] } });
  return containers.flatMap((c) => {
    const server = srvServerOf(c.Labels ?? {});
    return server ? [server] : [];
  });
}

/**
 * Points the SRV records of all servers to the new game host (same ports); without a usable host
 * name they are removed. Best effort per record: a stale record only costs the short address.
 */
async function retargetSrvRecords(provider: DnsProvider | null, host: string | null) {
  if (!provider) return;
  let servers: SrvServer[];
  try {
    servers = await listSrvServers();
  } catch (error) {
    console.warn(`DNS: cannot list the servers, SRV records not updated: ${messageOf(error)}`);
    return;
  }
  const target = srvTargetOf(host);
  if (!target && servers.length > 0) {
    console.warn(`DNS: game host '${host ?? ''}' is not a host name, removing the SRV records`);
  }
  for (const change of planSrvRetarget(target, servers)) {
    const { record } = change.server;
    try {
      if (change.kind === 'set') {
        await DnsService.setSrv({ ...provider, target: target! }, record, change.port);
        console.info(`DNS: SRV ${record} -> ${target}:${change.port}`);
      } else if (change.kind === 'delete') {
        await DnsService.deleteSrv(provider, record);
        console.info(`DNS: removed SRV ${record}`);
      } else {
        console.warn(
          `DNS: SRV ${record} left as it is, the port of '${change.server.name}' is unknown`
        );
      }
    } catch (error) {
      console.warn(`DNS: SRV ${record} was not updated, fix it by hand: ${messageOf(error)}`);
    }
  }
}

/** Game host without a tunnel: QUBE_GAME_HOST, else the base domain. */
function hostWithoutTunnel(): string | null {
  return process.env.QUBE_GAME_HOST?.trim() || getRootDomain();
}

async function readContainer(): Promise<{
  condition: ContainerCondition;
  startedAt: Date | null;
}> {
  const info = await inspectSidecar();
  if (!info) return { condition: 'missing', startedAt: null };
  const running = info.State.Running && !info.State.Restarting;
  return {
    condition: running ? 'running' : 'stopped',
    startedAt: info.State.StartedAt ? new Date(info.State.StartedAt) : null,
  };
}

/** Live state of a configured tunnel; Docker trouble becomes state `error` instead of a failed request. */
async function readLiveState(): Promise<
  Pick<TunnelModel.status, 'state' | 'lastHandshakeAt' | 'error'>
> {
  try {
    const { condition, startedAt } = await readContainer();
    const lastHandshake = condition === 'running' ? await readHandshake() : null;
    const state = tunnelState({ container: condition, startedAt, lastHandshake, now: new Date() });
    const log = state === 'error' || state === 'no-handshake' ? await readSidecarLog() : null;
    const error =
      state === 'error' && condition === 'missing'
        ? (setupError ?? log ?? 'The tunnel container does not exist.')
        : log;
    return { state, lastHandshakeAt: lastHandshake?.toISOString() ?? null, error };
  } catch (error) {
    return { state: 'error', lastHandshakeAt: null, error: messageOf(error) };
  }
}

async function readServersOutside(tunnel: ActiveTunnel, network: string) {
  try {
    return findServersOutside(await listServerFacts(), tunnel.connection.portRange, network);
  } catch (error) {
    console.warn(`Tunnel: cannot list the servers: ${messageOf(error)}`);
    return [];
  }
}

export class TunnelService {
  /**
   * Startup: loads the saved tunnel (a broken file counts as not configured). The backup of an
   * old tunnel.json moves to dns-backup.json; if that fails, starting fails and nothing is lost.
   */
  static async load(): Promise<void> {
    const dir = readConfigDir();
    await loadSavedTunnel(dir, (legacy) => importLegacyRecords(dir, legacy, configuredZone()));
  }

  /** Startup: brings the container in line with the saved state; never throws. */
  static async reconcile(): Promise<void> {
    const tunnel = getSavedTunnel();
    try {
      await exclusively(async () => {
        await settleRecords(tunnel?.managedRecords ?? []);
        if (tunnel) await applySidecar(tunnel);
        else await removeSidecar();
      });
    } catch (error) {
      console.error(`Tunnel: reconciling the container failed: ${messageOf(error)}`);
    }
  }

  static async get(): Promise<TunnelModel.status> {
    const tunnel = getSavedTunnel();
    const config = readTunnelConfig(process.env, tunnel);
    const common = {
      dnsAvailable: readDnsProvider() !== null,
      subnet: readTunnelSubnet(),
      vpsSetupCommand: vpsSetupCommand(),
    };
    if (!tunnel || !config) {
      return {
        ...common,
        configured: false,
        state: 'off',
        lastHandshakeAt: null,
        endpoint: null,
        portRange: null,
        gameHost: null,
        dnsRecord: null,
        ...webFields(null),
        vpsAddress: null,
        error: null,
        serversOutside: [],
      };
    }
    return {
      ...common,
      configured: true,
      ...(await readLiveState()),
      endpoint: tunnel.connection.endpoint,
      portRange: tunnel.connection.portRange,
      gameHost: effectiveGameHost(tunnel),
      dnsRecord: tunnel.dnsRecord,
      ...webFields(tunnel),
      vpsAddress: await resolveVpsAddress(tunnel.connection.host),
      serversOutside: await readServersOutside(tunnel, config.network),
    };
  }

  static async save(body: TunnelModel.saveBody): Promise<TunnelModel.status> {
    let connection;
    let requested;
    try {
      connection = decodeConnectionCode(body.code);
      requested = parseGameHost(body.gameHost);
    } catch (error) {
      throw status(400, messageOf(error));
    }
    await exclusively(async () => {
      const dns = readDnsProvider();
      const plan = planGameHost({
        requested,
        connection,
        domain: getRootDomain(),
        zone: dns?.zone ?? null,
      });
      const previous = getSavedTunnel();
      const managed = previous?.managedRecords ?? [];
      const dir = readConfigDir();
      const vpsAddress = body.pointDomain ? await resolveVpsAddress(connection.host) : null;
      const names = domainRecordNames(getRootDomain(), dns?.zone ?? null);
      const request = domainRequest({
        pointDomain: body.pointDomain,
        dnsAvailable: dns !== null,
        web: connection.web,
        names,
        vpsAddress,
        hasManaged: managed.length > 0,
      });
      const draft = {
        code: body.code.replace(/\s+/g, ''),
        gameHost: plan.gameHost,
        dnsRecord: plan.record?.name ?? null,
        managedRecords: managed,
        savedAt: new Date().toISOString(),
      };
      let recordSet = false;
      let domainUndo = async () => {};
      try {
        // The network check comes first: it can fail on a subnet clash and nothing has changed yet.
        await NetworkService.ensureTunnelNetwork(
          readTunnelConfig(process.env, { ...draft, connection })!
        );
        if (dns && plan.record) {
          await DnsService.setA(dns, plan.record.name, plan.record.ip);
          recordSet = true;
        }
        const applied = await applyDomainRequest({
          dns,
          request,
          names: names ?? [],
          vpsAddress,
          managed,
          dir,
        });
        domainUndo = applied.undo;
        await saveTunnel(dir, { ...draft, managedRecords: applied.managed });
      } catch (error) {
        if (dns && plan.record && recordSet) await restoreRecord(dns, plan.record, previous);
        await domainUndo();
        throw status(500, `Saving the tunnel failed: ${messageOf(error)}`);
      }
      // Records that are no longer managed go back, plus any left over from earlier failures.
      await settleRecords(getSavedTunnel()!.managedRecords);
      // The SRV records move first, the old A record may only go once nothing points to it.
      await retargetSrvRecords(dns, effectiveGameHost(getSavedTunnel()!));
      if (previous?.dnsRecord && previous.dnsRecord !== draft.dnsRecord) {
        await deleteRecord(dns, previous.dnsRecord);
      }
      await applySidecar(getSavedTunnel()!);
    });
    return this.get();
  }

  /** Stops the tunnel and forgets the code; servers keep their network and ports. */
  static async remove(): Promise<TunnelModel.status> {
    await exclusively(async () => {
      try {
        await removeSidecar();
      } catch (error) {
        throw status(500, `Stopping the tunnel container failed: ${messageOf(error)}`);
      }
      const dns = readDnsProvider();
      const dnsRecord = getSavedTunnel()?.dnsRecord ?? null;
      try {
        await removeSavedTunnel(readConfigDir());
      } catch (error) {
        throw status(500, `Removing the saved tunnel failed: ${messageOf(error)}`);
      }
      await retargetSrvRecords(dns, hostWithoutTunnel());
      await deleteRecord(dns, dnsRecord);
      await settleRecords([]);
      setupError = null;
    });
    return this.get();
  }
}
