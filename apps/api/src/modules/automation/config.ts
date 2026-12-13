import { readBackupConfig } from '../backups/config';
import { MAX_IDLE_MINUTES, MIN_IDLE_MINUTES } from './model';
import type { AutomationModel } from './model';

type Env = Record<string, string | undefined>;

/** `QUBE_AUTO_STOP_MINUTES`: empty or `off` = no automatic stop; throws with the variable name on a bad value. */
function readDefaultIdleMinutes(env: Env): number | null {
  const text = env.QUBE_AUTO_STOP_MINUTES?.trim().toLowerCase();
  if (!text || text === 'off') return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < MIN_IDLE_MINUTES || value > MAX_IDLE_MINUTES) {
    throw new Error(
      `QUBE_AUTO_STOP_MINUTES must be off or a whole number from ${MIN_IDLE_MINUTES} to ${MAX_IDLE_MINUTES}`
    );
  }
  return value;
}

/** What a server gets that has no settings of its own; built from the environment. */
export function readAutomationDefaults(env: Env = process.env): AutomationModel.automation {
  const { schedule, keep } = readBackupConfig(env);
  return { backup: { schedule, keep }, autoStop: { idleMinutes: readDefaultIdleMinutes(env) } };
}
