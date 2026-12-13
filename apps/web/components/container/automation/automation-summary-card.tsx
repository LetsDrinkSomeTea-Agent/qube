'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getAutomation } from '@/lib/api';
import {
  describeAutoStop,
  describeBackup,
  formatClock,
  type AutomationInfo,
} from '@/lib/automation';
import { usePolling } from '@/lib/use-polling';
import Link from 'next/link';
import { useState } from 'react';

const POLL_INTERVAL_MS = 30_000;

interface Reading {
  info: AutomationInfo | null;
  error: string | null;
}

interface AutomationSummaryCardProps {
  containerId: string;
  isRunning: boolean;
  /** Ohne Datenordner gibt es keine Backups; die Zeile entfällt dann. */
  hasData: boolean;
}

/** Kurzfassung der Automatik (Backup-Zeitplan, Auto-Stop) für die Übersicht, mit Link zu den Einstellungen. */
export function AutomationSummaryCard({
  containerId,
  isRunning,
  hasData,
}: AutomationSummaryCardProps) {
  const [reading, setReading] = useState<Reading | null>(null);

  usePolling(
    async () => {
      const { data, error } = await getAutomation(containerId);
      setReading({ info: data, error });
    },
    { intervalMs: POLL_INTERVAL_MS }
  );

  const info = reading?.info;
  const stopsAt = isRunning && info?.idle.stopsAt ? formatClock(info.idle.stopsAt) : '';

  return (
    <Card size="sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">Automation</CardTitle>
        <Button variant="outline" size="lg" asChild>
          <Link href={`/container/${containerId}/settings`}>Edit</Link>
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm">
        {!reading && <p className="text-muted-foreground">Loading…</p>}
        {reading?.error && <p className="text-muted-foreground">{reading.error}</p>}
        {info && (
          <>
            {hasData && (
              <p>
                <span className="text-muted-foreground">Backups: </span>
                {describeBackup(info.settings.backup)}
              </p>
            )}
            {info.autoStopSupported && (
              <p>
                <span className="text-muted-foreground">Auto-stop: </span>
                {describeAutoStop(info.settings.autoStop)}
              </p>
            )}
            {stopsAt && (
              <p className="text-muted-foreground">Stops at {stopsAt} if nobody joins.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
