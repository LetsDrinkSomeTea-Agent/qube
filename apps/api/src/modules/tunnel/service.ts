import { status } from 'elysia';
import { DnsService, readDnsProvider, type DnsProvider } from '../../utils/dns';
import { getRootDomain } from '../../utils/connection';
import { effectiveGameHost, readTunnelConfig, readTunnelSubnet } from '../../utils/tunnel';
import { decodeConnectionCode } from '../../utils/tunnel/code';
import { NetworkService } from '../container/service';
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
import {
  findServersOutside,
  tunnelState,
  vpsSetupCommand,
  type ContainerCondition,
} from './status';
import {
  getSavedTunnel,
  loadSavedTunnel,
  readConfigDir,
  removeSavedTunnel,
  saveTunnel,
  type ActiveTunnel,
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
  /** Startup: loads the saved tunnel (a broken file counts as not configured). */
  static async load(): Promise<void> {
    await loadSavedTunnel(readConfigDir());
  }

  /** Startup: brings the container in line with the saved state; never throws. */
  static async reconcile(): Promise<void> {
    const tunnel = getSavedTunnel();
    try {
      await exclusively(async () => {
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
      const saved = {
        code: body.code.replace(/\s+/g, ''),
        gameHost: plan.gameHost,
        dnsRecord: plan.record?.name ?? null,
        savedAt: new Date().toISOString(),
      };
      try {
        // The network check comes first: it can fail on a subnet clash and nothing has changed yet.
        await NetworkService.ensureTunnelNetwork(
          readTunnelConfig(process.env, { ...saved, connection })!
        );
        if (dns && plan.record) await DnsService.setA(dns, plan.record.name, plan.record.ip);
        await saveTunnel(readConfigDir(), saved);
      } catch (error) {
        throw status(500, `Saving the tunnel failed: ${messageOf(error)}`);
      }
      if (previous?.dnsRecord && previous.dnsRecord !== saved.dnsRecord) {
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
      await deleteRecord(readDnsProvider(), getSavedTunnel()?.dnsRecord ?? null);
      try {
        await removeSavedTunnel(readConfigDir());
      } catch (error) {
        throw status(500, `Removing the saved tunnel failed: ${messageOf(error)}`);
      }
      setupError = null;
    });
    return this.get();
  }
}
