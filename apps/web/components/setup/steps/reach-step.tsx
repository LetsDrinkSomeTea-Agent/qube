import { CheckList } from '@/components/setup/check-list';
import { CodeBlock } from '@/components/setup/code-block';
import { Hint, StepCard } from '@/components/setup/step-card';
import { TunnelView } from '@/components/tunnel/tunnel-view';
import { cn } from '@/lib/utils';
import { APPLY_COMMAND, ENV_SNIPPETS } from '@/lib/setup';
import type { Reachability, SetupStatus } from '@/types/setup';
import type { TunnelStatus } from '@/types/tunnel';
import { IconRouter, IconWorldUpload, type Icon } from '@tabler/icons-react';

interface OptionProps {
  icon: Icon;
  title: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}

function Option({ icon: OptionIcon, title, selected, disabled, onSelect, children }: OptionProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors hover:bg-muted/50 disabled:opacity-60',
        selected && 'border-primary bg-primary/5 ring-1 ring-primary'
      )}
    >
      <span className="flex items-center gap-2 font-medium">
        <OptionIcon className="size-5" />
        {title}
      </span>
      <span className="text-muted-foreground">{children}</span>
    </button>
  );
}

function RouterGuide({ status }: { status: SetupStatus }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-medium">Open the game ports at your router</h3>
      <ol className="flex list-decimal flex-col gap-3 pl-5 text-muted-foreground">
        <li className="flex flex-col gap-2">
          <span>
            Limit the ports qube uses to one range, so you only forward that range. Add this to{' '}
            <code>.env</code> and apply it:
          </span>
          <CodeBlock code={ENV_SNIPPETS.portRange} />
          <CodeBlock code={APPLY_COMMAND} />
        </li>
        <li>
          In your router, forward that range (TCP and UDP) to the local IP address of this host.
          Without a range, forward the ports of each server you deploy.
        </li>
        <li>
          Players connect to <code>{status.gameHost}:&lt;port&gt;</code>. The exact address is on
          the page of each server.
        </li>
      </ol>
      <CheckList checks={status.checks} names={['portRange']} />
    </div>
  );
}

interface ReachStepProps {
  status: SetupStatus;
  tunnel: TunnelStatus | null;
  tunnelError: string | null;
  pending: boolean;
  onChoose: (reachability: Reachability) => void;
  onTunnelStatus: (status: TunnelStatus) => void;
}

export function ReachStep({
  status,
  tunnel,
  tunnelError,
  pending,
  onChoose,
  onTunnelStatus,
}: ReachStepProps) {
  const { reachability } = status;

  return (
    <StepCard
      title="Reach your players"
      description="Choose how players outside your network connect to your servers."
    >
      <div role="group" aria-label="Connection method" className="grid gap-3 md:grid-cols-2">
        <Option
          icon={IconRouter}
          title="Port forwarding at your router"
          selected={reachability === 'router'}
          disabled={pending}
          onSelect={() => onChoose('router')}
        >
          The simplest option if your internet connection has its own public IPv4 address. It does
          not work behind CGNAT or DS-Lite, which many mobile and some cable providers use.
        </Option>
        <Option
          icon={IconWorldUpload}
          title="Tunnel through a VPS"
          selected={reachability === 'tunnel'}
          disabled={pending}
          onSelect={() => onChoose('tunnel')}
        >
          Use it if you cannot forward ports, sit behind CGNAT, or want to keep your home IP hidden.
          Players keep their real IP address. It can carry the web UI and browser games (ports
          80/443) as well. A small VPS from about 1 EUR per month is enough, because it only
          forwards traffic.
        </Option>
      </div>

      {reachability === 'router' && <RouterGuide status={status} />}
      {reachability === 'tunnel' && (
        <TunnelView initial={tunnel} initialError={tunnelError} onStatus={onTunnelStatus} />
      )}
      {reachability === null && <Hint>Pick one to see what to do next.</Hint>}
    </StepCard>
  );
}
