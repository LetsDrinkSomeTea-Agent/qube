'use client';

import { getJob } from '@/lib/api';
import { jobEventsPath } from '@/lib/api-routes';
import {
  EMPTY_TRACKER,
  isJobFinished,
  parseJobEvent,
  trackJob,
  type JobTracker,
} from '@/lib/deploy-progress';
import type { DeployJob } from '@/types/deploy';
import { useEffect, useState } from 'react';

interface DeployJobState extends JobTracker {
  /** Der Stream ist abgebrochen und der Job war danach nicht als beendet bekannt. */
  connectionLost: boolean;
}

/** Folgt einem Deploy-Job per SSE; bei Verbindungsabbruch einmal per Server Action nachfragen. */
export function useDeployJob(jobId: string, basePath: string): DeployJobState {
  const [tracker, setTracker] = useState<JobTracker>(EMPTY_TRACKER);
  const [connectionLost, setConnectionLost] = useState(false);

  useEffect(() => {
    let disposed = false;
    let finished = false;
    const source = new EventSource(jobEventsPath(basePath, jobId));

    const apply = (job: DeployJob) => {
      setTracker((previous) => trackJob(previous, job));
      if (!isJobFinished(job)) return;
      finished = true;
      source.close();
    };

    source.onmessage = (event) => {
      const job = parseJobEvent(event.data);
      if (job) apply(job);
    };

    source.onerror = async () => {
      // Kein automatisches Neuverbinden: EventSource würde nach dem Ende des Streams endlos neu anfragen.
      source.close();
      if (finished) return;
      const { data } = await getJob(jobId);
      if (disposed) return;
      if (data) apply(data);
      if (!data || !isJobFinished(data)) setConnectionLost(true);
    };

    return () => {
      disposed = true;
      source.close();
    };
  }, [jobId, basePath]);

  return { ...tracker, connectionLost };
}
