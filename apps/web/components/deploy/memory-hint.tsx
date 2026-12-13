import { formatMb } from '@/lib/format';
import { cn } from '@/lib/utils';
import { IconAlertTriangle } from '@tabler/icons-react';

interface MemoryHintProps {
  /** Voraussichtlich benötigter Speicher; ohne Angabe gibt es keinen Hinweis. */
  requiredMb?: number;
  /** Verfügbarer Speicher des Hosts; null/undefined, wenn unbekannt. */
  availableMb?: number | null;
}

export function MemoryHint({ requiredMb, availableMb }: MemoryHintProps) {
  if (requiredMb === undefined) return null;
  const known = availableMb !== null && availableMb !== undefined;
  const tooLittle = known && requiredMb > availableMb;

  return (
    <p
      className={cn(
        'flex items-center gap-2 rounded-md border px-3 py-2 text-sm',
        tooLittle
          ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400'
          : 'text-muted-foreground'
      )}
      role={tooLittle ? 'alert' : undefined}
    >
      {tooLittle && <IconAlertTriangle className="size-4 shrink-0" />}
      <span>
        Needs about {formatMb(requiredMb)}
        {known && `, ${formatMb(availableMb)} available`}
        {tooLittle && '. The host may run out of memory.'}
      </span>
    </p>
  );
}
