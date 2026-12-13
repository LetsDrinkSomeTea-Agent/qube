'use client';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getPlayers } from '@/lib/api';
import { formatPlayerCount, toPlayerStatus, type PlayerStatus } from '@/lib/players';
import { usePolling } from '@/lib/use-polling';
import { IconUsers } from '@tabler/icons-react';
import { useState } from 'react';

const POLL_INTERVAL_MS = 15_000;

export function PlayersCard({
  containerId,
  isRunning,
}: {
  containerId: string;
  isRunning: boolean;
}) {
  const [status, setStatus] = useState<PlayerStatus | null>(null);

  usePolling(async () => setStatus(toPlayerStatus(await getPlayers(containerId))), {
    intervalMs: POLL_INTERVAL_MS,
    enabled: isRunning,
  });

  return (
    <Card size="sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">
          Players
          {isRunning && status?.kind === 'online' && (
            <span className="ml-2 text-muted-foreground tabular-nums">
              {formatPlayerCount(status.online.length, status.max)}
            </span>
          )}
        </CardTitle>
        <IconUsers className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        {!isRunning && <p className="text-sm text-muted-foreground">Server is stopped.</p>}
        {isRunning && !status && <p className="text-sm text-muted-foreground">Loading…</p>}
        {isRunning && status?.kind === 'starting' && (
          <p className="text-sm text-muted-foreground">Server is starting…</p>
        )}
        {isRunning && status?.kind === 'unavailable' && (
          <p className="text-sm text-muted-foreground">Player list is not available.</p>
        )}
        {isRunning && status?.kind === 'online' && status.online.length === 0 && (
          <p className="text-sm text-muted-foreground">Nobody is online.</p>
        )}
        {isRunning && status?.kind === 'online' && status.online.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {status.online.map((player) => (
              <Badge key={player} variant="outline" className="font-mono">
                {player}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
