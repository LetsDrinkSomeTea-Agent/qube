'use client';

import * as React from 'react';
import { Progress as ProgressPrimitive } from 'radix-ui';

import { cn } from '@/lib/utils';

interface ProgressProps extends React.ComponentProps<typeof ProgressPrimitive.Root> {
  /** Farbe des Balkens, z. B. für Warnungen. */
  indicatorClassName?: string;
}

/** `value` null/undefined = unbestimmt (pulsierender Balken). */
function Progress({ className, indicatorClassName, value, ...props }: ProgressProps) {
  const indeterminate = value === null || value === undefined;
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      className={cn('bg-primary/20 relative h-2 w-full overflow-hidden rounded-full', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          'bg-primary h-full transition-all',
          indeterminate && 'w-full animate-pulse',
          indicatorClassName
        )}
        style={indeterminate ? undefined : { width: `${value}%` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
