'use client';

import { Button } from '@/components/ui/button';
import { getSetup, getTunnel, updateSetup } from '@/lib/api';
import { describeSetupError, STEPS, stepState, type StepId } from '@/lib/setup';
import { usePolling } from '@/lib/use-polling';
import type { Reachability, SetupStatus } from '@/types/setup';
import type { TunnelStatus } from '@/types/tunnel';
import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { SetupStepper } from './setup-stepper';
import { DnsStep } from './steps/dns-step';
import { DomainStep } from './steps/domain-step';
import { DoneStep } from './steps/done-step';
import { ExtrasStep } from './steps/extras-step';
import { ReachStep } from './steps/reach-step';
import { ServerStep } from './steps/server-step';
import { WelcomeStep } from './steps/welcome-step';

const POLL_INTERVAL_MS = 5000;

interface SetupWizardProps {
  /** Stand beim Laden der Seite; ohne Antwort der API zeigt die Seite nur die Fehlermeldung. */
  initial: SetupStatus;
  /** Stand des Tunnels beim Laden der Seite; der Assistent hält ihn danach selbst aktuell. */
  tunnel: TunnelStatus | null;
  tunnelError: string | null;
}

export function SetupWizard({ initial, tunnel: initialTunnel, tunnelError }: SetupWizardProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [tunnel, setTunnel] = useState(initialTunnel);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [finishing, setFinishing] = useState(false);

  usePolling(
    async () => {
      const { data, error: failure, status: httpStatus } = await getSetup();
      if (data) {
        setStatus(data);
        setError(null);
      } else {
        setError(describeSetupError(failure ?? 'Unknown error', httpStatus));
      }
    },
    { intervalMs: POLL_INTERVAL_MS, immediate: false }
  );

  // Schritt 3 richtet sich nach dem Tunnel, auch wenn Schritt 2 gerade nicht offen ist.
  usePolling(
    async () => {
      const { data } = await getTunnel();
      if (data) setTunnel(data);
    },
    { intervalMs: POLL_INTERVAL_MS, enabled: status.reachability === 'tunnel', immediate: false }
  );

  async function choose(reachability: Reachability) {
    setChoosing(true);
    const { data, error: failure } = await updateSetup({ reachability });
    setChoosing(false);
    if (failure || !data) return toast.error(failure ?? 'Could not save your choice');
    setStatus(data);
  }

  async function finish() {
    setFinishing(true);
    const { data, error: failure } = await updateSetup({ completed: true });
    if (failure || !data) {
      setFinishing(false);
      return toast.error(failure ?? 'Could not finish the setup');
    }
    router.push('/');
    router.refresh();
  }

  const stepViews: Record<StepId, React.ReactNode> = {
    welcome: <WelcomeStep status={status} />,
    reach: (
      <ReachStep
        status={status}
        tunnel={tunnel}
        tunnelError={tunnelError}
        pending={choosing}
        onChoose={choose}
        onTunnelStatus={setTunnel}
      />
    ),
    domain: <DomainStep status={status} tunnel={tunnel} />,
    dns: <DnsStep status={status} />,
    extras: <ExtrasStep status={status} />,
    server: <ServerStep status={status} />,
    done: <DoneStep status={status} finishing={finishing} onFinish={finish} />,
  };
  const isLast = current === STEPS.length - 1;

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <SetupStepper
        states={STEPS.map(({ id }) => stepState(id, status))}
        current={current}
        onSelect={setCurrent}
      />

      {error && (
        <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
          {error} Showing the last known status.
        </div>
      )}

      {stepViews[STEPS[current].id]}

      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="lg"
          disabled={current === 0}
          onClick={() => setCurrent(current - 1)}
        >
          <IconArrowLeft /> Back
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground max-md:h-10"
          disabled={finishing}
          onClick={finish}
        >
          Skip setup
        </Button>
        <Button size="lg" disabled={isLast} onClick={() => setCurrent(current + 1)}>
          Next <IconArrowRight />
        </Button>
      </div>
    </div>
  );
}
