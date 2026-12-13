import { t } from 'elysia';

export namespace GamesModel {
  export const portSpec = t.Object({
    name: t.String(),
    container: t.Number(),
    protocol: t.Union([t.Literal('tcp'), t.Literal('udp')]),
    count: t.Optional(t.Number()),
    primary: t.Optional(t.Boolean()),
    internal: t.Optional(t.Boolean()),
  });

  export const gameInfo = t.Object({
    id: t.String(),
    name: t.String(),
    description: t.String(),
    category: t.Optional(t.String()),
    /** JSON schema of the deploy options (title, description, default per field). */
    options: t.Record(t.String(), t.Unknown()),
    ports: t.Array(portSpec),
    http: t.Boolean(),
    hasConsole: t.Boolean(),
    hasPlayers: t.Boolean(),
    defaultMemoryMb: t.Optional(t.Number()),
  });
  export type gameInfo = typeof gameInfo.static;
}
