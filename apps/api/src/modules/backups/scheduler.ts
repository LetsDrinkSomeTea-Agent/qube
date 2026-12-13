import { matchesCron } from '../../utils/cron';
import type { CronSchedule } from '../../utils/cron';

const CHECK_INTERVAL_MS = 15_000;

export interface MinuteScheduler {
  /** Looks at the clock; starts the task if this minute matches the schedule and is new. */
  tick(now?: Date): void;
  stop(): void;
}

const minuteOf = (date: Date) => Math.floor(date.getTime() / 60_000);

/**
 * Runs `task` in every minute that matches the cron schedule. It checks the clock a few times per
 * minute instead of arming a timer per run, so it needs no cron library and survives clock changes.
 * A task that is still running when the next run is due is skipped, not stacked.
 */
export function startMinuteScheduler(
  schedule: CronSchedule,
  task: () => Promise<void>
): MinuteScheduler {
  let lastMinute = -1;
  let running = false;

  const tick = (now: Date = new Date()) => {
    const minute = minuteOf(now);
    if (minute === lastMinute) return;
    lastMinute = minute;
    if (!matchesCron(schedule, now)) return;
    if (running) {
      console.warn('Scheduled backups are still running, skipping this run.');
      return;
    }
    running = true;
    task()
      .catch((error) => console.error(`Scheduled backups failed: ${error}`))
      .finally(() => (running = false));
  };

  const timer = setInterval(tick, CHECK_INTERVAL_MS);
  return { tick, stop: () => clearInterval(timer) };
}
