import { Elysia, t } from 'elysia';
import { docker } from '../container/service';

export const health = new Elysia({ prefix: '/health' }).get(
  '/',
  async ({ query }) => {
    if (!query.docker) return { status: 'ok' as const };
    const dockerReachable = await docker.ping().then(
      () => true,
      () => false
    );
    return { status: 'ok' as const, docker: dockerReachable };
  },
  {
    query: t.Object({ docker: t.Optional(t.Boolean({ default: false })) }),
    response: t.Object({ status: t.Literal('ok'), docker: t.Optional(t.Boolean()) }),
    tags: ['Health'],
  }
);
