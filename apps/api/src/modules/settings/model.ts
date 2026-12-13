import { t } from 'elysia';

export namespace SettingsModel {
  export const current = t.Object({
    game: t.String({ description: 'Game id, see GET /games' }),
    name: t.String(),
    options: t.Record(t.String(), t.Unknown(), {
      description: 'Options as deployed; secrets (passwords) are not included',
    }),
  });
  export type current = typeof current.static;

  export const updateBody = t.Object({
    name: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
    options: t.Record(t.String(), t.Unknown(), {
      description:
        'All options as in POST /servers. A secret that is empty or missing keeps its current value.',
    }),
  });
  export type updateBody = typeof updateBody.static;
}
