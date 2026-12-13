const BYTES_PER_MB = 1024 * 1024;

/** The parts of one sample of `GET /containers/{id}/stats` (Linux) that we read. */
export interface DockerStatsSample {
  cpu_stats: CpuStats;
  /** The sample before; with stream=false Docker fills it with a reading taken ~1 s earlier. */
  precpu_stats: CpuStats;
  memory_stats: {
    usage?: number;
    limit?: number;
    stats?: { inactive_file?: number; total_inactive_file?: number };
  };
}

interface CpuStats {
  cpu_usage: { total_usage: number; percpu_usage?: number[] };
  system_cpu_usage?: number;
  online_cpus?: number;
}

export interface ContainerStats {
  /** 100 = one fully used CPU core, like `docker stats`. */
  cpuPercent: number;
  memoryUsedMb: number;
  /** null when the container has no memory limit. */
  memoryLimitMb: number | null;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** CPU time of the container relative to the whole system, times the number of CPUs (docker CLI). */
export function calculateCpuPercent(sample: DockerStatsSample): number {
  const { cpu_stats: cpu, precpu_stats: previous } = sample;
  const cpuDelta = cpu.cpu_usage.total_usage - previous.cpu_usage.total_usage;
  const systemDelta = (cpu.system_cpu_usage ?? 0) - (previous.system_cpu_usage ?? 0);
  if (cpuDelta <= 0 || systemDelta <= 0) return 0;

  const onlineCpus = cpu.online_cpus || cpu.cpu_usage.percpu_usage?.length || 1;
  return (cpuDelta / systemDelta) * onlineCpus * 100;
}

/** Memory in use without the page cache that can be reclaimed (usage - inactive file, as docker CLI). */
export function calculateMemoryUsedBytes(sample: DockerStatsSample): number {
  const { usage = 0, stats } = sample.memory_stats;
  const inactiveFile = stats?.inactive_file ?? stats?.total_inactive_file ?? 0;
  return Math.max(usage - inactiveFile, 0);
}

/**
 * `memoryLimitBytes` is the configured limit of the container (HostConfig.Memory, 0 = none):
 * the limit in the sample is the host's memory for containers without one.
 */
export function computeContainerStats(
  sample: DockerStatsSample,
  memoryLimitBytes: number
): ContainerStats {
  return {
    cpuPercent: round(calculateCpuPercent(sample), 2),
    memoryUsedMb: round(calculateMemoryUsedBytes(sample) / BYTES_PER_MB, 1),
    memoryLimitMb: memoryLimitBytes > 0 ? Math.round(memoryLimitBytes / BYTES_PER_MB) : null,
  };
}
