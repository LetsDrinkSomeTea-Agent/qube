// Fortschrittsanzeige eines Deployments: reiner Kern ohne React und I/O.

import type { DeployJob, JobStage } from '@/types/deploy';

export const STAGE_LABELS: Record<JobStage, string> = {
  queued: 'Queued',
  pulling: 'Downloading image',
  stopping: 'Stopping the old server',
  creating: 'Creating',
  starting: 'Starting',
  done: 'Done',
  error: 'Failed',
};

/** Neu anlegen (POST /servers) oder die Einstellungen eines Servers ändern (PUT /container/:id/options). */
export type JobKind = 'deploy' | 'update';

const PIPELINES: Record<JobKind, JobStage[]> = {
  deploy: ['queued', 'pulling', 'creating', 'starting', 'done'],
  // Das alte Image wird vor dem Stoppen geladen, damit der Server kurz ausfällt.
  update: ['queued', 'pulling', 'stopping', 'creating', 'starting', 'done'],
};

/** Der Schritt „Starting“ gehört nur zum Ablauf, wenn der Server danach laufen soll. */
export const pipelineStages = (startServer: boolean, kind: JobKind = 'deploy'): JobStage[] =>
  startServer ? PIPELINES[kind] : PIPELINES[kind].filter((stage) => stage !== 'starting');

export const isJobFinished = (job: Pick<DeployJob, 'stage'>) =>
  job.stage === 'done' || job.stage === 'error';

export type StepState = 'pending' | 'active' | 'complete' | 'failed';

export interface Step {
  stage: JobStage;
  label: string;
  state: StepState;
}

/**
 * Zustand jedes Schritts. Bei einem Fehler meldet der Job nur 'error'; `lastStage` ist die
 * zuletzt gesehene Stufe davor und bestimmt, welcher Schritt fehlgeschlagen ist.
 */
export function describeSteps(
  stages: JobStage[],
  current: JobStage,
  lastStage: JobStage | null
): Step[] {
  const position = stages.indexOf(current === 'error' ? (lastStage ?? 'queued') : current);
  return stages.map((stage, index) => {
    let state: StepState = 'pending';
    if (current === 'done' || index < position) state = 'complete';
    else if (index === position) state = current === 'error' ? 'failed' : 'active';
    return { stage, label: STAGE_LABELS[stage], state };
  });
}

/** Unterhalb dieser Gesamtgröße ist die Prozentzahl noch nicht belastbar (Layer werden erst entdeckt). */
const MIN_RELIABLE_TOTAL_BYTES = 5 * 1024 * 1024;

/**
 * Prozent des Image-Downloads. `total` wächst, während Layer entdeckt werden – die Anzeige darf
 * dabei nie zurückspringen. null = unbestimmt (noch kein belastbarer Wert).
 */
export function nextPercent(
  previous: number | null,
  progress?: DeployJob['progress']
): number | null {
  if (!progress || progress.total < MIN_RELIABLE_TOTAL_BYTES) return previous;
  const raw = Math.min(100, Math.max(0, (progress.current / progress.total) * 100));
  return previous === null ? raw : Math.max(previous, raw);
}

/** Was die Anzeige über den Verlauf eines Jobs weiß (der Job allein kennt die Vorgeschichte nicht). */
export interface JobTracker {
  job: DeployJob | null;
  percent: number | null;
  /** Letzte Stufe vor 'error': sagt, welcher Schritt fehlgeschlagen ist. */
  lastStage: JobStage | null;
}

export const EMPTY_TRACKER: JobTracker = { job: null, percent: null, lastStage: null };

export function trackJob(previous: JobTracker, job: DeployJob): JobTracker {
  return {
    job,
    percent: nextPercent(previous.percent, job.progress),
    lastStage: job.stage === 'error' ? previous.lastStage : job.stage,
  };
}

/** Eine SSE-Nachricht des Job-Streams; null bei etwas, das kein Job ist. */
export function parseJobEvent(data: string): DeployJob | null {
  try {
    const job: unknown = JSON.parse(data);
    if (typeof job !== 'object' || job === null) return null;
    const { id, stage } = job as Partial<DeployJob>;
    return typeof id === 'string' && typeof stage === 'string' && stage in STAGE_LABELS
      ? (job as DeployJob)
      : null;
  } catch {
    return null;
  }
}

/** Deployments, die in der Serverliste auffallen sollen: alles außer erfolgreich beendet. */
export const visibleJobs = (jobs: DeployJob[]) => jobs.filter((job) => job.stage !== 'done');
