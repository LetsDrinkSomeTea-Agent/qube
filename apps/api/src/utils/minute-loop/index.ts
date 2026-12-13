const CHECK_INTERVAL_MS = 15_000;
/** How far back a run looks for minutes it missed while an earlier run was still going. */
const MAX_CATCH_UP_MINUTES = 60;
const MS_PER_MINUTE = 60_000;

export interface MinuteLoop {
  /** Looks at the clock; starts the task if there is a new minute and no run is going. */
  tick(now?: Date): void;
  stop(): void;
}

const minuteOf = (date: Date) => Math.floor(date.getTime() / MS_PER_MINUTE);

/**
 * Runs `task` once per minute with the minutes (oldest first) it has to handle: the current one,
 * plus the ones that went by while the previous run was still going (at most an hour back), so
 * that nothing due in the meantime is lost. A run is never stacked on another one. It checks the
 * clock a few times per minute instead of arming a timer per run, so it survives clock changes.
 */
export function startMinuteLoop(
  name: string,
  task: (minutes: Date[]) => Promise<void>
): MinuteLoop {
  let lastStarted = -1;
  let lastWarned = -1;
  let running = false;

  const tick = (now: Date = new Date()) => {
    const minute = minuteOf(now);
    if (minute === lastStarted) return;
    if (running) {
      if (minute !== lastWarned) console.warn(`${name} is still running, catching up afterwards.`);
      lastWarned = minute;
      return;
    }
    const first =
      lastStarted < 0 ? minute : Math.max(lastStarted + 1, minute - MAX_CATCH_UP_MINUTES + 1);
    lastStarted = minute;
    const minutes = Array.from(
      { length: minute - first + 1 },
      (_, index) => new Date((first + index) * MS_PER_MINUTE)
    );
    running = true;
    // The executor runs at once, and a task that throws synchronously becomes a rejection, too.
    new Promise<void>((resolve) => resolve(task(minutes)))
      .catch((error) => console.error(`${name} failed: ${error}`))
      .finally(() => (running = false));
  };

  const timer = setInterval(tick, CHECK_INTERVAL_MS);
  return { tick, stop: () => clearInterval(timer) };
}
