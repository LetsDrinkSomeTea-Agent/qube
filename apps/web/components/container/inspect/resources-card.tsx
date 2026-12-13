'use client';

import { MemoryUsage } from '@/components/container/memory-usage';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getContainerStats } from '@/lib/api';
import { formatPercent } from '@/lib/format';
import { usePolling } from '@/lib/use-polling';
import type { ContainerStats } from '@/types/monitoring';
import { IconActivity } from '@tabler/icons-react';
import { useState } from 'react';

const POLL_INTERVAL_MS = 5000;

interface Reading {
  stats: ContainerStats | null;
  error: string | null;
}

export function ResourcesCard({
  containerId,
  isRunning,
}: {
  containerId: string;
  isRunning: boolean;
}) {
  const [reading, setReading] = useState<Reading | null>(null);

  usePolling(
    async () => {
      const { data, error } = await getContainerStats(containerId);
      setReading({ stats: data, error });
    },
    { intervalMs: POLL_INTERVAL_MS, enabled: isRunning }
  );

  return (
    <Card size="sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">Resources</CardTitle>
        <IconActivity className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!isRunning && <p className="text-sm text-muted-foreground">Server is stopped.</p>}
        {isRunning && !reading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {isRunning && reading?.error && (
          <p className="text-sm text-muted-foreground">{reading.error}</p>
        )}
        {isRunning && reading?.stats && (
          <>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">CPU</span>
              <span className="text-sm tabular-nums">
                {formatPercent(reading.stats.cpuPercent)}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">RAM</span>
              <MemoryUsage stats={reading.stats} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
