import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatMb } from '@/lib/format';
import { isMemoryLow, percentOf } from '@/lib/system-memory';
import type { SystemInfo } from '@/types/monitoring';
import { IconAlertTriangle, IconCpu, IconServer } from '@tabler/icons-react';

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{icon}</span>
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto font-medium tabular-nums">{value}</span>
    </div>
  );
}

export function SystemCard({
  system,
  className,
}: {
  system: SystemInfo | null;
  className?: string;
}) {
  if (!system) {
    return (
      <Card size="sm" className={className}>
        <CardHeader>
          <CardTitle>System</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          System information is not available.
        </CardContent>
      </Card>
    );
  }

  const { memoryTotalMb, memoryAvailableMb, reservedMemoryMb, cpus, servers } = system;
  const usedMb = memoryAvailableMb === null ? null : memoryTotalMb - memoryAvailableMb;

  return (
    <Card size="sm" className={className}>
      <CardHeader>
        <CardTitle>System</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Memory available</span>
            <span className="font-medium tabular-nums">
              {memoryAvailableMb === null
                ? `${formatMb(memoryTotalMb)} total`
                : `${formatMb(memoryAvailableMb)} / ${formatMb(memoryTotalMb)}`}
            </span>
          </div>
          <Progress
            value={usedMb === null ? 0 : percentOf(usedMb, memoryTotalMb)}
            aria-label="Memory in use"
            indicatorClassName={isMemoryLow(system) ? 'bg-amber-500' : undefined}
          />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Reserved by server limits</span>
            <span className="font-medium tabular-nums">{formatMb(reservedMemoryMb)}</span>
          </div>
          <Progress
            value={percentOf(reservedMemoryMb, memoryTotalMb)}
            aria-label="Reserved memory"
          />
        </div>

        {isMemoryLow(system) && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400"
          >
            <IconAlertTriangle className="size-4 shrink-0" />
            Available memory is low. Starting more servers may fail.
          </p>
        )}

        <div className="flex flex-col gap-2">
          <Stat icon={<IconCpu className="size-4" />} label="CPUs" value={String(cpus)} />
          <Stat
            icon={<IconServer className="size-4" />}
            label="Servers running"
            value={`${servers.running} / ${servers.total}`}
          />
        </div>
      </CardContent>
    </Card>
  );
}
