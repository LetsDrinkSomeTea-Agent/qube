import { t } from 'elysia';

export namespace ServerModel {
  export const createBody = t.Object({
    game: t.String({ description: 'Game id, see GET /games' }),
    name: t.String({ minLength: 1, maxLength: 64 }),
    subdomain: t.Optional(
      t.String({
        description:
          'Wanted subdomain, only for web games (others have none); derived from the name when omitted',
      })
    ),
    options: t.Optional(
      t.Record(t.String(), t.Unknown(), { description: 'Game options, see GET /games' })
    ),
    startOnDeploy: t.Optional(t.Boolean({ default: false })),
  });
  export type createBody = typeof createBody.static;

  export const jobStage = t.Union([
    t.Literal('queued'),
    t.Literal('pulling'),
    t.Literal('stopping'),
    t.Literal('creating'),
    t.Literal('starting'),
    t.Literal('done'),
    t.Literal('error'),
  ]);

  /** State of one deployment (ServerService.deploy) or settings change (SettingsService.update). */
  export const job = t.Object({
    id: t.String(),
    game: t.String({ description: 'Game id' }),
    name: t.String(),
    stage: jobStage,
    progress: t.Optional(
      t.Object(
        { current: t.Number(), total: t.Number() },
        { description: 'Bytes downloaded over all image layers; missing when not known (yet)' }
      )
    ),
    message: t.Optional(t.String()),
    containerId: t.Optional(t.String({ description: 'Set as soon as the container exists' })),
    error: t.Optional(t.String()),
    startedAt: t.String(),
    updatedAt: t.String(),
  });
  export type job = typeof job.static;

  export const deployAccepted = t.Object({ jobId: t.String() });
}
