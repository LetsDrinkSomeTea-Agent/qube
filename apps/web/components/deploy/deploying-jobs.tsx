import { Spinner } from '@/components/ui/spinner';
import { nextPercent, STAGE_LABELS } from '@/lib/deploy-progress';
import type { DeployJob } from '@/types/deploy';
import { IconCircleXFilled } from '@tabler/icons-react';
import Link from 'next/link';
import { PullProgress } from './pull-progress';

function DeployingJobRow({ job }: { job: DeployJob }) {
  const failed = job.stage === 'error';
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {failed ? (
          <IconCircleXFilled className="size-4 text-destructive" aria-label="Failed" />
        ) : (
          <Spinner />
        )}
        <span className="font-medium">
          {failed ? 'Deployment failed:' : 'Deploying…'} {job.name}
        </span>
        <span className="text-sm text-muted-foreground">
          {failed ? job.error : (job.message ?? STAGE_LABELS[job.stage])}
        </span>
        {failed && job.containerId && (
          <Link
            href={`/container/${job.containerId}`}
            className="text-sm text-blue-500 hover:underline"
          >
            Open server
          </Link>
        )}
      </div>
      {job.stage === 'pulling' && (
        <PullProgress progress={job.progress} percent={nextPercent(null, job.progress)} />
      )}
    </li>
  );
}

/** Laufende (und fehlgeschlagene) Deployments; zeigt nichts, wenn es keine gibt. */
export function DeployingJobs({ jobs }: { jobs: DeployJob[] }) {
  if (jobs.length === 0) return null;
  return (
    <ul className="divide-y rounded-md border" aria-label="Running deployments">
      {jobs.map((job) => (
        <DeployingJobRow key={job.id} job={job} />
      ))}
    </ul>
  );
}
