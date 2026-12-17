import { status } from 'elysia';
import { getConnectionHost, getRootDomain } from '../../utils/connection';
import { readDnsConfig, readDnsProvider, resolveIpv4 } from '../../utils/dns';
import { getPortRange } from '../../utils/ports';
import { isTraefikActive } from '../../utils/traefik';
import { docker } from '../container/service';
import { SystemService } from '../system/service';
import { TunnelService } from '../tunnel/service';
import { getSavedTunnel } from '../tunnel/store';
import { readConfigDir } from '../tunnel/store';
import type { SetupModel } from './model';
import { buildSetupStatus, type SetupInput } from './status';
import { applyUpdate, readSetupFile, writeSetupFile } from './store';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function readDns(): SetupInput['dns'] {
  try {
    const provider = readDnsProvider();
    if (!provider) return null;
    return {
      provider: provider.provider,
      zone: provider.zone,
      srvActive: readDnsConfig() !== null,
    };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

/** Docker facts; a Docker error is a finding of the status, not a failed request. */
async function readDockerFacts(): Promise<
  Pick<SetupInput, 'dockerReachable' | 'servers' | 'memoryTotalMb' | 'cpus'>
> {
  try {
    await docker.ping();
    const info = await SystemService.getInfo();
    return {
      dockerReachable: true,
      servers: info.servers.total,
      memoryTotalMb: info.memoryTotalMb,
      cpus: info.cpus,
    };
  } catch {
    return { dockerReachable: false, servers: 0, memoryTotalMb: 0, cpus: 0 };
  }
}

export class SetupService {
  static async get(): Promise<SetupModel.status> {
    const stored = await readSetupFile(readConfigDir());
    // A tunnel set up directly on the tunnel page counts as the choice.
    const saved = {
      ...stored,
      reachability: stored.reachability ?? (getSavedTunnel() ? ('tunnel' as const) : null),
    };
    const domain = getRootDomain();
    const [dockerFacts, tunnel, domainAddresses] = await Promise.all([
      readDockerFacts(),
      saved.reachability === 'tunnel' ? TunnelService.get() : null,
      domain ? resolveIpv4(domain) : [],
    ]);
    return buildSetupStatus({
      saved,
      domain,
      traefikActive: isTraefikActive(),
      traefikEnabled: process.env.TRAEFIK_ENABLED === 'true',
      dns: readDns(),
      curseforgeKeySet: Boolean(process.env.CF_API_KEY?.trim()),
      tunnelState: tunnel?.state ?? null,
      tunnelWeb: tunnel?.web ?? null,
      vpsAddress: tunnel?.vpsAddress ?? null,
      domainAddresses,
      gameHost: getConnectionHost(),
      portRange: getPortRange(),
      ...dockerFacts,
    });
  }

  static async update(body: SetupModel.updateBody): Promise<SetupModel.status> {
    const dir = readConfigDir();
    try {
      await writeSetupFile(dir, applyUpdate(await readSetupFile(dir), body, new Date()));
    } catch (error) {
      throw status(500, `Saving the setup failed: ${messageOf(error)}`);
    }
    return this.get();
  }
}
