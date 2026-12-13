import type { ServerModel } from './model';

const DEFAULT_RETENTION_MS = 10 * 60 * 1000;

export type DeployJob = ServerModel.job;
type JobPatch = Partial<
  Pick<DeployJob, 'stage' | 'progress' | 'message' | 'containerId' | 'error'>
>;
type JobListener = (job: DeployJob) => void;

export function isJobFinished(job: DeployJob): boolean {
  return job.stage === 'done' || job.stage === 'error';
}

/**
 * In-memory register of deployments. Finished jobs are dropped `retentionMs` after their last
 * change; that happens on access, so no timer keeps the process busy.
 * shortcut: jobs are lost on restart; a deployment that was interrupted then simply has no job.
 */
export class JobRegistry {
  private readonly jobs = new Map<string, DeployJob>();
  private readonly listeners = new Map<string, Set<JobListener>>();
  private readonly now: () => number;
  private readonly retentionMs: number;

  constructor(options: { now?: () => number; retentionMs?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.retentionMs = options.retentionMs ?? DEFAULT_RETENTION_MS;
  }

  create(params: { game: string; name: string }): DeployJob {
    this.prune();
    const timestamp = new Date(this.now()).toISOString();
    const job: DeployJob = {
      id: crypto.randomUUID(),
      ...params,
      stage: 'queued',
      startedAt: timestamp,
      updatedAt: timestamp,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  get(id: string): DeployJob | undefined {
    this.prune();
    return this.jobs.get(id);
  }

  /** Newest first. */
  list(): DeployJob[] {
    this.prune();
    return [...this.jobs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  /** Applies the changes, stamps `updatedAt` and tells the subscribers. Unknown ids are ignored. */
  update(id: string, patch: JobPatch): DeployJob | undefined {
    const job = this.jobs.get(id);
    if (!job) return undefined;

    const updated: DeployJob = { ...job, ...patch, updatedAt: new Date(this.now()).toISOString() };
    this.jobs.set(id, updated);
    for (const listener of this.listeners.get(id) ?? []) listener(updated);
    return updated;
  }

  /** Calls `listener` after every change of the job; returns the function that stops it. */
  subscribe(id: string, listener: JobListener): () => void {
    const listeners = this.listeners.get(id) ?? new Set<JobListener>();
    listeners.add(listener);
    this.listeners.set(id, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.listeners.delete(id);
    };
  }

  private prune() {
    const oldest = this.now() - this.retentionMs;
    for (const [id, job] of this.jobs) {
      if (isJobFinished(job) && Date.parse(job.updatedAt) < oldest) {
        this.jobs.delete(id);
        this.listeners.delete(id);
      }
    }
  }
}

export const deployJobs = new JobRegistry();
