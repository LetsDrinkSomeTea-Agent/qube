import { CheckList } from '@/components/setup/check-list';
import { Hint, StepCard } from '@/components/setup/step-card';
import { Button } from '@/components/ui/button';
import { formatMb } from '@/lib/format';
import type { SetupStatus } from '@/types/setup';
import { IconPlus } from '@tabler/icons-react';
import Link from 'next/link';

export function ServerStep({ status }: { status: SetupStatus }) {
  return (
    <StepCard title="First server" description="Pick a game and deploy your first server.">
      <CheckList checks={status.checks} names={['firstServer']} />
      <Hint>
        This host has {formatMb(status.memoryTotalMb)} RAM in total. Every server reserves its own
        memory, so check the free memory on the dashboard before you start several. The address
        players use is shown on the page of each server.
      </Hint>
      <div>
        <Button size="lg" asChild>
          <Link href="/browse">
            <IconPlus /> Deploy a server
          </Link>
        </Button>
      </div>
    </StepCard>
  );
}
