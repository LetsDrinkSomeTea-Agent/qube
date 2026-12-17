import { CheckList } from '@/components/setup/check-list';
import { Hint, StepCard } from '@/components/setup/step-card';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { checksNeedingAction } from '@/lib/setup';
import type { CheckName, SetupStatus } from '@/types/setup';
import { IconCheck } from '@tabler/icons-react';

interface DoneStepProps {
  status: SetupStatus;
  finishing: boolean;
  onFinish: () => void;
}

export function DoneStep({ status, finishing, onFinish }: DoneStepProps) {
  const open = checksNeedingAction(status.checks).length;

  return (
    <StepCard
      title="Done"
      description={
        open === 0
          ? 'Everything is set up.'
          : `${open} ${open === 1 ? 'item needs' : 'items need'} your attention.`
      }
    >
      <CheckList
        checks={status.checks}
        names={Object.keys(status.checks) as CheckName[]}
        showHelp={false}
      />
      <Hint>
        You can come back to this guide any time with the &quot;Setup guide&quot; link on the
        dashboard.
      </Hint>
      <div>
        <Button size="lg" disabled={finishing} onClick={onFinish}>
          {finishing ? <Spinner /> : <IconCheck />}
          Finish setup
        </Button>
      </div>
    </StepCard>
  );
}
