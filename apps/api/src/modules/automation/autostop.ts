import type { AutomationModel } from './model';

const MS_PER_MINUTE = 60_000;

/** A running server, as far as the auto-stop needs to know it. */
export interface RunningServer {
  key: string;
  name: string;
  containerId: string;
  /** `State.StartedAt` of the container: changes with every start, restart and replacement. */
  startedAt: string;
  supportsPlayers: boolean;
}

/** Everything the monitor gets from outside, so it runs without Docker and a real clock. */
export interface AutoStopDeps {
  now: () => Date;
  listRunning: () => Promise<RunningServer[]>;
  settingsOf: (key: string) => Promise<AutomationModel.automation>;
  /** Number of players online; null when the query fails (e.g. the server is still starting). */
  countPlayers: (server: RunningServer) => Promise<number | null>;
  isLocked: (key: string) => boolean;
  /** Stops the server regularly, holding its lock. */
  stop: (server: RunningServer) => Promise<void>;
}

export interface IdleState {
  since: Date;
  stopsAt: Date;
}

export interface AutoStopMonitor {
  /** Looks at every running server once; call it once per minute. */
  check(): Promise<void>;
  /** Since when the server has had no players and when it will be stopped; null if not idle. */
  idleOf(key: string, idleMinutes: number | null): IdleState | null;
}

interface IdleEntry {
  since: Date;
  /** A restart or a replaced container (settings change) starts counting from scratch. */
  startedAt: string;
}

export function createAutoStopMonitor(deps: AutoStopDeps): AutoStopMonitor {
  const idle = new Map<string, IdleEntry>();

  async function checkOne(server: RunningServer): Promise<void> {
    const { idleMinutes } = (await deps.settingsOf(server.key)).autoStop;
    if (idleMinutes === null || !server.supportsPlayers) {
      idle.delete(server.key);
      return;
    }
    // Busy with a backup, restore or settings change: look again next minute.
    if (deps.isLocked(server.key)) return;

    const players = await deps.countPlayers(server);
    // No answer: the state stays as it is, a starting server must not count as idle.
    if (players === null) return;
    if (players > 0) {
      idle.delete(server.key);
      return;
    }
    const now = deps.now();
    const entry = idle.get(server.key);
    if (!entry || entry.startedAt !== server.startedAt) {
      idle.set(server.key, { since: now, startedAt: server.startedAt });
      return;
    }
    if (now.getTime() - entry.since.getTime() < idleMinutes * MS_PER_MINUTE) return;
    idle.delete(server.key);
    console.info(`Stopping '${server.name}': no players for ${idleMinutes} minutes.`);
    try {
      await deps.stop(server);
    } catch (error) {
      console.error(`Auto-stop of '${server.name}' failed: ${error}`);
    }
  }

  return {
    async check() {
      const running = await deps.listRunning();
      const runningKeys = new Set(running.map((server) => server.key));
      for (const key of idle.keys()) if (!runningKeys.has(key)) idle.delete(key);

      for (const server of running) {
        try {
          await checkOne(server);
        } catch (error) {
          // One broken server must not keep the others from being checked.
          console.error(`Auto-stop check of '${server.name}' failed: ${error}`);
        }
      }
    },

    idleOf(key, idleMinutes) {
      const entry = idle.get(key);
      if (!entry || idleMinutes === null) return null;
      return {
        since: entry.since,
        stopsAt: new Date(entry.since.getTime() + idleMinutes * MS_PER_MINUTE),
      };
    },
  };
}
