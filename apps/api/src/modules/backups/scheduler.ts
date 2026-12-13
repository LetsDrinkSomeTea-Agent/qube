import { matchesCron, parseCron } from '../../utils/cron';

/** The servers whose own backup schedule matches at least one of the minutes. */
export function selectDue<T extends { schedule: string | null }>(
  servers: T[],
  minutes: Date[]
): T[] {
  return servers.filter(({ schedule }) => {
    if (schedule === null) return false;
    const cron = parseCron(schedule);
    return minutes.some((minute) => matchesCron(cron, minute));
  });
}
