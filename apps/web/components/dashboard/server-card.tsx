import { ConnectionAddress } from '@/components/container/connection-address';
import { MemoryUsage } from '@/components/container/memory-usage';
import { PlayersSummary } from '@/components/container/players-summary';
import { GameIcon } from '@/components/games/game-icons';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatPercent } from '@/lib/format';
import type { PlayerStatus } from '@/lib/players';
import type { ContainerInfo } from '@/types/container';
import type { ContainerStats } from '@/types/monitoring';
import Link from 'next/link';
import { QuickActions } from './quick-actions';

interface ServerCardProps {
  container: ContainerInfo;
  stats?: ContainerStats;
  players?: PlayerStatus;
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export function ServerCard({ container, stats, players }: ServerCardProps) {
  const isRunning = container.status === 'running';

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-3">
        <GameIcon gameId={container.game} className="size-8 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate">
            <Link href={`/container/${container.id}`} className="hover:underline">
              {container.name}
            </Link>
          </CardTitle>
          <p className="truncate text-sm text-muted-foreground">{container.gameName}</p>
        </div>
        {isRunning ? (
          <Badge className="bg-green-500">Running</Badge>
        ) : (
          <Badge className="bg-red-500">Stopped</Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ConnectionAddress address={container.address} />

        {isRunning && (
          <div className="grid grid-cols-2 gap-4">
            <Metric label="RAM">
              {stats ? <MemoryUsage stats={stats} /> : <span className="text-sm">…</span>}
            </Metric>
            <Metric label="CPU">
              <span className="text-sm tabular-nums">
                {stats ? formatPercent(stats.cpuPercent) : '…'}
              </span>
            </Metric>
            {container.hasPlayers && players && (
              <Metric label="Players">
                <span className="text-sm">
                  <PlayersSummary status={players} />
                </span>
              </Metric>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <QuickActions containerId={container.id} isRunning={isRunning} />
          <Link
            href={`/container/${container.id}`}
            className="inline-flex items-center rounded-md px-3 text-sm text-muted-foreground hover:text-foreground"
          >
            Details
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
