'use client';

import { DeployingJobs } from '@/components/deploy/deploying-jobs';
import { AutoRefresh } from '@/components/core/auto-refresh';
import type { DeployJob } from '@/types/deploy';
import type { ContainerInfo } from '@/types/container';
import type { ContainerStats } from '@/types/monitoring';
import { useMemo } from 'react';
import { DataTable } from './data-table';
import columnDefinitions, { type ContainerRow } from './columns';
import { Card, CardContent, CardTitle } from '../ui/card';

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
    <Card>
      <AutoRefresh intervalMs={REFRESH_INTERVAL_MS} />
      <CardTitle className="pl-4 pb-2 border-b">Servers</CardTitle>
      <CardContent className="flex flex-col gap-4">
        <DeployingJobs jobs={jobs} />
        <DataTable data={rows} columns={columnDefinitions} />
      </CardContent>
    </Card>
  );
}
