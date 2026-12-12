import { t } from 'elysia';

export namespace ServerModel {
  export const createBody = t.Object({
    game: t.String({ description: 'Game id, see GET /games' }),
    name: t.String({ minLength: 1, maxLength: 64 }),
    subdomain: t.Optional(
      t.String({ description: 'Wanted subdomain; derived from the name when omitted' })
    ),
    options: t.Optional(
      t.Record(t.String(), t.Unknown(), { description: 'Game options, see GET /games' })
    ),
    startOnDeploy: t.Optional(t.Boolean({ default: false })),
  });
  export type createBody = typeof createBody.static;
}
