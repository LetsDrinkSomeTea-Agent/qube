import { describe, expect, test } from 'bun:test';
import { computeContainerStats } from '.';
import type { DockerStatsSample } from '.';

const MB = 1024 * 1024;

/** Shape of a real `docker stats --no-stream` sample (cgroup v2, 2 CPUs), values shortened. */
const sample: DockerStatsSample = {
  cpu_stats: {
    cpu_usage: { total_usage: 267_133_000 + 50_000_000 },
    system_cpu_usage: 707_053_130_000_000 + 2_000_000_000,
    online_cpus: 2,
  },
  precpu_stats: {
    cpu_usage: { total_usage: 267_133_000 },
    system_cpu_usage: 707_053_130_000_000,
    online_cpus: 2,
  },
  memory_stats: {
    usage: 1000 * MB,
    limit: 8192 * MB,
    stats: { inactive_file: 200 * MB },
  },
};

describe('computeContainerStats', () => {
  test('cpu: container delta / system delta x CPUs x 100', () => {
    // 50 ms of 2000 ms system time on 2 CPUs = 5 % of two cores
    expect(computeContainerStats(sample, 0).cpuPercent).toBe(5);
  });

  test('memory: usage minus the inactive file cache', () => {
    expect(computeContainerStats(sample, 0).memoryUsedMb).toBe(800);
  });

  test('memory: cgroup v1 reports total_inactive_file', () => {
    const v1: DockerStatsSample = {
      ...sample,
      memory_stats: { usage: 500 * MB, stats: { total_inactive_file: 100 * MB } },
    };
    expect(computeContainerStats(v1, 0).memoryUsedMb).toBe(400);
  });

  test('memory limit comes from the container configuration, 0 means none', () => {
    expect(computeContainerStats(sample, 2048 * MB).memoryLimitMb).toBe(2048);
    expect(computeContainerStats(sample, 0).memoryLimitMb).toBeNull();
  });

  test('cpu is 0 without a usable delta (first sample, idle container)', () => {
    const first: DockerStatsSample = { ...sample, precpu_stats: { cpu_usage: { total_usage: 0 } } };
    expect(computeContainerStats(first, 0).cpuPercent).toBe(0);
    const idle: DockerStatsSample = { ...sample, cpu_stats: sample.precpu_stats };
    expect(computeContainerStats(idle, 0).cpuPercent).toBe(0);
  });

  test('cpu count falls back to the per-CPU list', () => {
    const old: DockerStatsSample = {
      ...sample,
      cpu_stats: {
        ...sample.cpu_stats,
        online_cpus: undefined,
        cpu_usage: { ...sample.cpu_stats.cpu_usage, percpu_usage: [1, 2, 3, 4] },
      },
    };
    expect(computeContainerStats(old, 0).cpuPercent).toBe(10);
  });

  test('memory never goes negative', () => {
    const odd: DockerStatsSample = {
      ...sample,
      memory_stats: { usage: 10 * MB, stats: { inactive_file: 20 * MB } },
    };
    expect(computeContainerStats(odd, 0).memoryUsedMb).toBe(0);
  });
});
