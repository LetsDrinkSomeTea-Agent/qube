import { APPLY_COMMAND, CHECK_HELP, CHECK_LABELS, type CheckHelp } from '@/lib/setup';
import type { CheckName, CheckState, SetupChecks } from '@/types/setup';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleDashed,
  IconCircleOff,
  type Icon,
} from '@tabler/icons-react';
import { CodeBlock } from './code-block';

interface StateLook {
  icon: Icon;
  className: string;
  label: string;
}

const STATE_LOOK: Record<CheckState, StateLook> = {
  ok: { icon: IconCircleCheck, className: 'text-green-600', label: 'Done' },
  action: { icon: IconAlertTriangle, className: 'text-amber-500', label: 'Action needed' },
  optional: { icon: IconCircleDashed, className: 'text-muted-foreground', label: 'Optional' },
  off: { icon: IconCircleOff, className: 'text-muted-foreground', label: 'Not used' },
};

export function CheckIcon({ state }: { state: CheckState }) {
  const { icon: StateIcon, className, label } = STATE_LOOK[state];
  return <StateIcon className={`size-5 shrink-0 ${className}`} aria-label={label} role="img" />;
}

interface CheckListProps {
  checks: SetupChecks;
  names: CheckName[];
  /** false: only status and detail (summaries). */
  showHelp?: boolean;
  /** Anleitungen je Check; Standard CHECK_HELP. */
  help?: Partial<Record<CheckName, CheckHelp>>;
}

/** Zeilen mit Status und Detail; bei allem außer `ok`/`off` die Anleitung aus `help`, falls es eine gibt. */
export function CheckList({
  checks,
  names,
  showHelp = true,
  help: helpTexts = CHECK_HELP,
}: CheckListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {names.map((name) => {
        const { state, detail } = checks[name];
        const needsHelp = showHelp && (state === 'action' || state === 'optional');
        const help = needsHelp ? helpTexts[name] : undefined;
        return (
          <li key={name} className="flex flex-col gap-2">
            <div className="flex items-start gap-3">
              <CheckIcon state={state} />
              <div className="min-w-0 text-sm">
                <p className="font-medium">{CHECK_LABELS[name]}</p>
                <p className="text-muted-foreground">{detail}</p>
              </div>
            </div>
            {help && (
              <div className="flex flex-col gap-2 text-sm text-muted-foreground md:pl-8">
                <p>{help.text}</p>
                {help.snippet && <CodeBlock code={help.snippet} />}
                <CodeBlock code={APPLY_COMMAND} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
