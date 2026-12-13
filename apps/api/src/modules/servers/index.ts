import { Elysia, status, t } from 'elysia';
import { ContainerModel } from '../container/model';
import { throttleLatest, sseResponse } from '../../utils/sse';
import { deployJobs, isJobFinished } from './jobs';
import { ServerModel } from './model';
import { ServerService } from './service';

/** Job events arrive in bursts while an image is pulled; clients get at most this many per second. */
const MAX_EVENTS_PER_SECOND = 4;

const jobParams = t.Object({ id: t.String() });

export const servers = new Elysia({ prefix: '/servers' })
  .post(
    '/',
    async ({ body, set }) => {
      const accepted = await ServerService.deploy(body);
      set.status = 202;
      return accepted;
    },
    {
      body: ServerModel.createBody,
      response: {
        202: ServerModel.deployAccepted,
        400: ContainerModel.response,
        404: ContainerModel.response,
        409: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Servers'],
    }
  )
  .get('/jobs', () => deployJobs.list(), {
    response: { 200: t.Array(ServerModel.job) },
    tags: ['Servers'],
  })
  .get(
    '/jobs/:id',
    ({ params }) => deployJobs.get(params.id) ?? status(404, `Job ${params.id} not found.`),
    {
      params: jobParams,
      response: { 200: ServerModel.job, 404: ContainerModel.response },
      tags: ['Servers'],
    }
  )
  .get(
    '/jobs/:id/events',
    ({ params, request, server }) => {
      const job = deployJobs.get(params.id);
      if (!job) return status(404, `Job ${params.id} not found.`);

      // Server-Sent Events: `data: <job as JSON>` per change, the stream ends with 'done' or 'error'.
      return sseResponse(request, server, ({ send, end }) => {
        const throttle = throttleLatest(send, 1000 / MAX_EVENTS_PER_SECOND);
        const publish = (state: ServerModel.job) => {
          throttle.push(state);
          if (!isJobFinished(state)) return;
          throttle.flush();
          end();
        };
        const unsubscribe = deployJobs.subscribe(job.id, publish);
        publish(job);
        return () => {
          unsubscribe();
          throttle.cancel();
        };
      });
    },
    {
      params: jobParams,
      response: { 404: ContainerModel.response },
      tags: ['Servers'],
    }
  );
