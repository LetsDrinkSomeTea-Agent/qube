const KB_PER_MB = 1024;

/** MemAvailable of /proc/meminfo in MB (what new processes can use without swapping); null when absent. */
export function parseMemAvailableMb(meminfo: string): number | null {
  const match = /^MemAvailable:\s+(\d+) kB$/m.exec(meminfo);
  return match ? Math.round(Number(match[1]) / KB_PER_MB) : null;
}
