import { cn } from '@/lib/utils';
import { STEPS, type StepState } from '@/lib/setup';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';

const STATE_CLASS: Record<StepState, string> = {
  ok: 'bg-green-600 text-white',
  action: 'bg-amber-500 text-white',
  optional: 'bg-muted text-muted-foreground',
};

const STATE_LABEL: Record<StepState, string> = {
  ok: 'done',
  action: 'action needed',
  optional: 'optional',
};

interface SetupStepperProps {
  states: StepState[];
  current: number;
  onSelect: (index: number) => void;
}

function StepMarker({ state, number }: { state: StepState; number: number }) {
  if (state === 'ok') return <IconCheck className="size-4" />;
  if (state === 'action') return <IconAlertTriangle className="size-4" />;
  return <span className="text-sm">{number}</span>;
}

/** Alle Schritte frei anklickbar; die Farbe zeigt den Stand, der Ring den aktuellen Schritt. */
export function SetupStepper({ states, current, onSelect }: SetupStepperProps) {
  return (
    <nav aria-label="Setup steps">
      <ol className="flex items-start justify-between gap-1">
        {STEPS.map(({ id, title }, index) => (
          <li key={id} className="flex min-w-0 flex-1 justify-center">
            <button
              type="button"
              onClick={() => onSelect(index)}
              aria-current={index === current ? 'step' : undefined}
              aria-label={`Step ${index + 1}: ${title} (${STATE_LABEL[states[index]]})`}
              className="flex min-w-0 flex-col items-center gap-1 rounded-md p-1 max-md:min-h-10"
            >
              <span
                className={cn(
                  'flex size-9 items-center justify-center rounded-full',
                  STATE_CLASS[states[index]],
                  index === current && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                )}
              >
                <StepMarker state={states[index]} number={index + 1} />
              </span>
              <span
                className={cn(
                  'hidden text-center text-xs md:block',
                  index === current ? 'font-medium' : 'text-muted-foreground'
                )}
              >
                {title}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-center text-sm font-medium md:hidden">
        Step {current + 1} of {STEPS.length}: {STEPS[current].title}
      </p>
    </nav>
  );
}
