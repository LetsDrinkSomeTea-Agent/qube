'use client';

import { DeployingJobs } from '@/components/deploy/deploying-jobs';
import { AutoRefresh } from '@/components/core/auto-refresh';
import type { DeployJob } from '@/types/deploy';
import type { ContainerInfo } from '@/types/container';
import type { ContainerStats } from '@/types/monitoring';
import { useMemo } from 'react';
import { DataTable } from './data-table';
import columnDefinitions, { type ContainerRow } from './columns';
import { ServerCard } from './server-card';

const REFRESH_INTERVAL_MS = 5000;

interface ContainerListProps {
  containers: ContainerInfo[];
  /** Auslastung laufender Server nach Container-id. */
  stats: Record<string, ContainerStats>;
  /** Laufende und fehlgeschlagene Deployments. */
  jobs: DeployJob[];
}

export function ContainerList({ containers, stats, jobs }: ContainerListProps) {
  const rows = useMemo<ContainerRow[]>(
    () => containers.map((container) => ({ ...container, stats: stats[container.id] })),
    [containers, stats]
  );

  return (
    <section className="flex flex-col gap-4">
      <AutoRefresh intervalMs={REFRESH_INTERVAL_MS} />
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Servers</h1>
      <DeployingJobs jobs={jobs} />

      <div className="flex flex-col gap-3 md:hidden">
        {containers.map((container) => (
          <ServerCard key={container.id} container={container} stats={stats[container.id]} />
        ))}
        {containers.length === 0 && (
          <p className="text-muted-foreground">
            No servers yet. Deploy your first one to get started.
          </p>
        )}
      </div>

      <div className="hidden md:block">
        <DataTable data={rows} columns={columnDefinitions} />
      </div>
    </section>
  );
}
