import { ConnectionAddress } from '@/components/container/connection-address';
import { MemoryUsage } from '@/components/container/memory-usage';
import { PlayersSummary } from '@/components/container/players-summary';
import { GameIcon } from '@/components/games/game-icons';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatPercent } from '@/lib/format';
import type { PlayerStatus } from '@/lib/players';
import type { ContainerInfo } from '@/types/container';
import type { ContainerStats } from '@/types/monitoring';
import Link from 'next/link';
import { QuickActions } from './quick-actions';
import { StatusBadge } from './status-badge';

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

/**
 * Server als Karte (Dashboard, Serverliste auf dem Handy). Die ganze Karte führt zur Detailseite;
 * Adresse und Start/Stop liegen darüber (relative z-10) und bleiben einzeln bedienbar.
 */
export function ServerCard({ container, stats, players }: ServerCardProps) {
  const isRunning = container.status === 'running';

  return (
    <Card size="sm" className="relative transition-colors has-[a:hover]:bg-muted/30">
      <CardHeader className="flex flex-row items-center gap-3">
        <GameIcon gameId={container.game} className="size-8 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate">
            <Link
              href={`/container/${container.id}`}
              className="hover:underline after:absolute after:inset-0 after:content-['']"
            >
              {container.name}
            </Link>
          </CardTitle>
          <p className="truncate text-sm text-muted-foreground">{container.gameName}</p>
        </div>
        <StatusBadge status={container.status} />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="relative z-10 min-w-0">
          <ConnectionAddress address={container.address} className="text-sm" />
        </div>

        {isRunning && (
          <div className="grid grid-cols-2 gap-3">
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

        <div className="relative z-10 flex">
          <QuickActions containerId={container.id} isRunning={isRunning} />
        </div>
      </CardContent>
    </Card>
  );
}
