import { CheckList } from '@/components/setup/check-list';
import { Hint, StepCard } from '@/components/setup/step-card';
import { formatMb } from '@/lib/format';
import type { SetupStatus } from '@/types/setup';

export function WelcomeStep({ status }: { status: SetupStatus }) {
  return (
    <StepCard
      title="Welcome to qube"
      description="qube deploys and manages game servers in Docker containers, from this web UI."
    >
      <Hint>
        This guide walks you through the setup and shows what is already done. Settings that only
        work outside the web UI go into the <code>.env</code> file next to{' '}
        <code>docker-compose.yml</code>. After changing it, run the command shown with each hint.
      </Hint>
      <CheckList checks={status.checks} names={['docker', 'domain', 'https']} />
      <p className="text-muted-foreground">
        This host has {formatMb(status.memoryTotalMb)} RAM and {status.cpus} CPU
        {status.cpus === 1 ? '' : 's'}.
      </p>
    </StepCard>
  );
}
