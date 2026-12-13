import type { ServerModel } from 'api/src/modules/servers/model';

/** Zustand eines Deployments (POST /servers → GET /servers/jobs/:id). */
export type DeployJob = ServerModel.job;
export type JobStage = ServerModel.job['stage'];
