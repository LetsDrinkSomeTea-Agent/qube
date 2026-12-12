import { Type as t } from '@sinclair/typebox';

/** Option fields that Java and Bedrock servers share; only motd and onlineMode defaults differ. */
export function minecraftCommon(defaults: { motd: string; onlineMode: boolean }) {
  return {
    motd: t.String({
      title: 'Message of the day',
      description: 'Shown in the server list.',
      default: defaults.motd,
      maxLength: 200,
    }),
    difficulty: t.Union(
      [t.Literal('peaceful'), t.Literal('easy'), t.Literal('normal'), t.Literal('hard')],
      { title: 'Difficulty', description: 'Game difficulty.', default: 'normal' }
    ),
    maxPlayers: t.Integer({
      title: 'Max. players',
      description: 'Maximum number of players online at the same time.',
      default: 20,
      minimum: 1,
      maximum: 1000,
    }),
    onlineMode: t.Boolean({
      title: 'Online mode',
      description: 'Require a valid Minecraft/Xbox account to join.',
      default: defaults.onlineMode,
    }),
    whitelist: t.Optional(
      t.String({
        title: 'Whitelist',
        description: 'Comma-separated player names; only they may join. Empty = everyone.',
      })
    ),
    seed: t.Optional(
      t.String({ title: 'World seed', description: 'Seed for a new world. Empty = random.' })
    ),
    timezone: t.String({
      title: 'Time zone',
      description: 'IANA time zone for logs and schedules, e.g. Europe/Berlin.',
      default: 'Europe/Berlin',
    }),
  };
}
