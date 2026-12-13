import { t } from 'elysia';

export const MIN_BACKUPS_KEPT = 1;
export const MAX_BACKUPS_KEPT = 100;
export const MIN_IDLE_MINUTES = 5;
export const MAX_IDLE_MINUTES = 1440;

const schedule = t.Nullable(
  t.String({
    description: '5-field cron expression (server time); null = no scheduled backups',
  })
);
const autoStop = t.Object({
  idleMinutes: t.Nullable(
    t.Integer({
      minimum: MIN_IDLE_MINUTES,
      maximum: MAX_IDLE_MINUTES,
      description: 'Stop the server after this many minutes without players; null = off',
    })
  ),
});

export namespace AutomationModel {
  export const automation = t.Object({
    backup: t.Object({
      schedule,
      keep: t.Integer({
        minimum: MIN_BACKUPS_KEPT,
        maximum: MAX_BACKUPS_KEPT,
        description: 'Newest backups kept (manual ones count, too)',
      }),
    }),
    autoStop,
  });
  export type automation = typeof automation.static;

  /** What the API returns: the defaults come from the environment, where `keep` has no upper limit. */
  const shown = t.Object({
    backup: t.Object({ schedule, keep: t.Integer({ minimum: MIN_BACKUPS_KEPT }) }),
    autoStop,
  });

  export const response = t.Object({
    settings: shown,
    isDefault: t.Boolean({
      description: 'true: nothing saved for this server, the defaults apply',
    }),
    defaults: shown,
    autoStopSupported: t.Boolean({ description: 'false: the game has no player list' }),
    idle: t.Object({
      since: t.Nullable(t.String({ description: 'ISO time the server has had no players since' })),
      stopsAt: t.Nullable(t.String({ description: 'ISO time the server will be stopped' })),
    }),
  });
  export type response = typeof response.static;
}
