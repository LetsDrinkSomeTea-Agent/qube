'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { describeSteps, pipelineStages, type JobKind, type StepState } from '@/lib/deploy-progress';
import { cn } from '@/lib/utils';
import { IconCircle, IconCircleCheckFilled, IconCircleXFilled } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { PullProgress } from './pull-progress';
import { useDeployJob } from './use-deploy-job';

/** Texte je Art des Jobs: neuen Server anlegen oder Einstellungen ändern. */
const COPY: Record<
  JobKind,
  { title: (name: string) => string; failedTitle: string; failedHint: string; success: string }
> = {
  deploy: {
    title: (name) => `Deploying ${name}`,
    failedTitle: 'Deployment failed',
    failedHint: 'The server could not be created.',
    success: 'Server deployed',
  },
  update: {
    title: (name) => `Applying the settings of ${name}`,
    failedTitle: 'Saving the settings failed',
    failedHint: 'The previous settings are still in place.',
    success: 'Settings saved',
  },
};

interface DeployProgressProps {
  jobId: string;
  serverName: string;
  /** Beim Anlegen: soll der Server starten; beim Ändern: lief er vorher. */
  startOnDeploy: boolean;
  /** Standard: neuer Server. */
  mode?: JobKind;
  basePath: string;
  onBack: () => void;
}

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case 'complete':
      return <IconCircleCheckFilled className="size-5 text-green-500" aria-label="Completed" />;
    case 'active':
      return <Spinner className="size-5 text-primary" />;
    case 'failed':
      return <IconCircleXFilled className="size-5 text-destructive" aria-label="Failed" />;
    case 'pending':
      return <IconCircle className="size-5 text-muted-foreground/50" aria-label="Pending" />;
  }
}

export function DeployProgress({
  jobId,
  serverName,
  startOnDeploy,
  mode = 'deploy',
  basePath,
  onBack,
}: DeployProgressProps) {
  const copy = COPY[mode];
  const router = useRouter();
  const { job, percent, lastStage, connectionLost } = useDeployJob(jobId, basePath);

  const isDone = job?.stage === 'done';
  const containerId = job?.containerId;
  useEffect(() => {
    if (!isDone) return;
    toast.success(copy.success);
    router.push(containerId ? `/container/${containerId}` : '/container');
  }, [isDone, containerId, router, copy.success]);

  const stage = job?.stage ?? 'queued';
  const steps = describeSteps(pipelineStages(startOnDeploy, mode), stage, lastStage);
  const failed = stage === 'error';
  const error = failed ? (job?.error ?? copy.failedTitle) : null;
  const lostMessage = connectionLost
    ? 'Lost the connection to the server. The job may still be running, check the Servers page.'
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{failed ? copy.failedTitle : copy.title(serverName)}</CardTitle>
        <CardDescription>
          {failed ? copy.failedHint : (job?.message ?? 'Waiting for the API…')}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <ol className="flex flex-col gap-4" aria-label="Deployment steps">
          {steps.map((step) => (
            <li key={step.stage} className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <StepIcon state={step.state} />
                <span
                  className={cn(
                    step.state === 'pending' && 'text-muted-foreground',
                    step.state === 'active' && 'font-medium'
                  )}
                >
                  {step.label}
                </span>
              </div>
              {step.stage === 'pulling' && step.state === 'active' && (
                <div className="pl-8">
                  <PullProgress progress={job?.progress} percent={percent} />
                </div>
              )}
            </li>
          ))}
        </ol>

        {(error ?? lostMessage) && (
          <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
            {error ?? lostMessage}
          </div>
        )}

        {(failed || connectionLost) && (
          <div className="flex flex-wrap gap-2">
            {failed && (
              <Button variant="outline" onClick={onBack}>
                Back to form
              </Button>
            )}
            {containerId && (
              <Button variant="outline" asChild>
                <Link href={`/container/${containerId}`}>Open server</Link>
              </Button>
            )}
            {connectionLost && !failed && (
              <Button variant="outline" asChild>
                <Link href="/container">Go to servers</Link>
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
