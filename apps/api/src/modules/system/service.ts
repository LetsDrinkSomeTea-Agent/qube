import { readFile } from 'node:fs/promises';
import { parseMemAvailableMb } from '../../utils/meminfo';
import { readBackupConfig } from '../backups/config';
import { docker } from '../container/service';
import type { SystemModel } from './model';

const BYTES_PER_MB = 1024 * 1024;

export class SystemService {
  /** Capacity of the host and how much of it the qube servers claim. */
  static async getInfo(): Promise<SystemModel.info> {
    const [info, servers, meminfo] = await Promise.all([
      docker.info(),
      docker.listContainers({ all: true, filters: { label: ['qube.server'] } }),
      readFile('/proc/meminfo', 'utf8'),
    ]);

    const backups = readBackupConfig();
    const running = servers.filter((server) => server.State === 'running');
    const inspections = await Promise.allSettled(
      running.map((server) => docker.getContainer(server.Id).inspect())
    );
    const reservedBytes = inspections.reduce(
      (sum, result) =>
        sum + (result.status === 'fulfilled' ? (result.value.HostConfig.Memory ?? 0) : 0),
      0
    );

    return {
      memoryTotalMb: Math.round(info.MemTotal / BYTES_PER_MB),
      memoryAvailableMb: parseMemAvailableMb(meminfo),
      cpus: info.NCPU,
      servers: { total: servers.length, running: running.length },
      reservedMemoryMb: Math.round(reservedBytes / BYTES_PER_MB),
      backups: { schedule: backups.schedule, keep: backups.keep },
    };
  }
}
