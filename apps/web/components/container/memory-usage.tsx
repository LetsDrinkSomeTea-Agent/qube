import { Progress } from '@/components/ui/progress';
import { formatMbUsage } from '@/lib/format';
import { percentOf } from '@/lib/system-memory';
import type { ContainerStats } from '@/types/monitoring';

/** RAM-Verbrauch als Text und, mit Limit, als Balken. */
export function MemoryUsage({ stats }: { stats: ContainerStats }) {
  const { memoryUsedMb, memoryLimitMb } = stats;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm tabular-nums">{formatMbUsage(memoryUsedMb, memoryLimitMb)}</span>
      {memoryLimitMb !== null && (
        <Progress value={percentOf(memoryUsedMb, memoryLimitMb)} aria-label="Memory usage" />
      )}
    </div>
  );
}
