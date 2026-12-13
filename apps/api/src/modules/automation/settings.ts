import { Value } from '@sinclair/typebox/value';
import { parseCron } from '../../utils/cron';
import { AutomationModel } from './model';

/** The server-specific settings if they are valid (shape and cron), else null. */
export function parseAutomation(value: unknown): AutomationModel.automation | null {
  if (!Value.Check(AutomationModel.automation, value)) return null;
  return scheduleProblem(value) ? null : value;
}

function scheduleProblem(settings: AutomationModel.automation): string | null {
  const { schedule } = settings.backup;
  if (schedule === null) return null;
  try {
    parseCron(schedule);
    return null;
  } catch (error) {
    return `Invalid backup schedule: ${(error as Error).message}`;
  }
}

/** Why the settings cannot be saved for this kind of game; null when they can. */
export function findProblem(
  settings: AutomationModel.automation,
  game: { supportsPlayers: boolean }
): string | null {
  const problem = scheduleProblem(settings);
  if (problem) return problem;
  if (settings.autoStop.idleMinutes !== null && !game.supportsPlayers) {
    return 'Auto-stop needs a game with a player list.';
  }
  return null;
}

/** Without a player list there is no way to tell that a server is idle, so the auto-stop is off. */
export function withoutUnsupported(
  settings: AutomationModel.automation,
  game: { supportsPlayers: boolean }
): AutomationModel.automation {
  return game.supportsPlayers ? settings : { ...settings, autoStop: { idleMinutes: null } };
}
