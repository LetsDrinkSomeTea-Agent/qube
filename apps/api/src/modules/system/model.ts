import { t } from 'elysia';

export namespace SystemModel {
  export const info = t.Object({
    memoryTotalMb: t.Number({ description: 'Memory of the Docker host' }),
    memoryAvailableMb: t.Nullable(
      t.Number({
        description: 'MemAvailable of the API process; null where /proc/meminfo has none',
      })
    ),
    cpus: t.Number(),
    servers: t.Object({ total: t.Number(), running: t.Number() }),
    reservedMemoryMb: t.Number({
      description: 'Sum of the memory limits of the running servers',
    }),
    backups: t.Object({
      schedule: t.Nullable(
        t.String({ description: 'Cron expression; null = no scheduled backups' })
      ),
      keep: t.Number({ description: 'Backups kept per server' }),
    }),
  });
  export type info = typeof info.static;
}
