import { Progress } from '@/components/ui/progress';
import { formatByteProgress } from '@/lib/format';
import type { DeployJob } from '@/types/deploy';

interface PullProgressProps {
  progress?: DeployJob['progress'];
  /** Anteil in Prozent; null = unbestimmt. */
  percent: number | null;
}

/** Balken des Image-Downloads mit "123 / 336 MB". */
export function PullProgress({ progress, percent }: PullProgressProps) {
  return (
    <div className="flex flex-col gap-1">
      <Progress value={percent} aria-label="Image download" />
      {progress && percent !== null && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatByteProgress(progress.current, progress.total)}
        </span>
      )}
    </div>
  );
}
