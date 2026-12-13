import { status } from 'elysia';
import { getGame } from '../../games';
import { readBackupConfig } from '../backups/config';
import { serverKeyOf } from '../backups/names';
import { ContainerService, docker } from '../container/service';
import { isServerLocked, withServerLock } from '../servers/locks';
import { createAutoStopMonitor } from './autostop';
import type { RunningServer } from './autostop';
import { readAutomationDefaults } from './config';
import type { AutomationModel } from './model';
import { findProblem, withoutUnsupported } from './settings';
import { deleteAutomation, readAutomation, writeAutomation } from './store';

interface ServerFacts {
  key: string;
  supportsPlayers: boolean;
}

export class AutomationService {
  /** The settings that apply to a server: its own, else the defaults. */
  static async effective(key: string): Promise<AutomationModel.automation> {
    return (await readAutomation(readBackupConfig().dir, key)) ?? readAutomationDefaults();
  }

  static async get(containerId: string): Promise<AutomationModel.response> {
    return this.describe(await this.serverOf(containerId));
  }

  static async update(
    containerId: string,
    settings: AutomationModel.automation
  ): Promise<AutomationModel.response> {
    const server = await this.serverOf(containerId);
    const problem = findProblem(settings, server);
    if (problem) throw status(400, problem);
    await writeAutomation(readBackupConfig().dir, server.key, settings);
    return this.describe(server);
  }

  /** Back to the defaults. */
  static async reset(containerId: string): Promise<AutomationModel.response> {
    const server = await this.serverOf(containerId);
    await deleteAutomation(readBackupConfig().dir, server.key);
    return this.describe(server);
  }

  private static async serverOf(containerId: string): Promise<ServerFacts> {
    await ContainerService.verifyDockerConnection();
    const info = await ContainerService.inspectManaged(containerId);
    const game = getGame(info.Config.Labels['qube.server.game'] ?? '');
    return { key: serverKeyOf(info.Name, info.Id), supportsPlayers: Boolean(game?.players) };
  }

  private static async describe(server: ServerFacts): Promise<AutomationModel.response> {
    const stored = await readAutomation(readBackupConfig().dir, server.key);
    const defaults = withoutUnsupported(readAutomationDefaults(), server);
    const settings = stored ? withoutUnsupported(stored, server) : defaults;
    const idle = autoStopMonitor.idleOf(server.key, settings.autoStop.idleMinutes);
    return {
      settings,
      isDefault: stored === null,
      defaults,
      autoStopSupported: server.supportsPlayers,
      idle: {
        since: idle?.since.toISOString() ?? null,
        stopsAt: idle?.stopsAt.toISOString() ?? null,
      },
    };
  }
}

/** The running Qube servers, one entry per server (a settings change leaves two containers for a moment). */
async function listRunningServers(): Promise<RunningServer[]> {
  const containers = await docker.listContainers({ filters: { label: ['qube.server'] } });
  const unique = new Map<string, (typeof containers)[number]>();
  for (const container of containers) {
    const key = serverKeyOf(container.Names[0] ?? container.Id, container.Id);
    if (!unique.has(key)) unique.set(key, container);
  }
  const servers = await Promise.all(
    [...unique].map(async ([key, container]): Promise<RunningServer | null> => {
      const supportsPlayers = Boolean(getGame(container.Labels['qube.server.game'] ?? '')?.players);
      try {
        // The container list has no start time; only servers the monitor can act on need it.
        const startedAt = supportsPlayers
          ? (await docker.getContainer(container.Id).inspect()).State.StartedAt
          : '';
        return {
          key,
          name: container.Labels['qube.server.name'] ?? container.Names[0] ?? container.Id,
          containerId: container.Id,
          startedAt,
          supportsPlayers,
        };
      } catch {
        return null; // gone in the meantime
      }
    })
  );
  return servers.filter((server) => server !== null);
}

/** The one monitor of this process; the minute loop feeds it, the API reads its idle state. */
export const autoStopMonitor = createAutoStopMonitor({
  now: () => new Date(),
  listRunning: listRunningServers,
  settingsOf: (key) => AutomationService.effective(key),
  countPlayers: async (server) => {
    try {
      return (await ContainerService.getPlayers(server.containerId)).online.length;
    } catch {
      return null;
    }
  },
  isLocked: isServerLocked,
  stop: (server) =>
    withServerLock(
      server.key,
      async () => void (await ContainerService.stopContainer(server.containerId))
    ),
});
