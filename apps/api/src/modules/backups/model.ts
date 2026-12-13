import { t } from 'elysia';

export namespace BackupModel {
  export const entry = t.Object({
    id: t.String({
      description: 'File name, e.g. 20261212-0400.tar.gz (UTC); also the download id',
    }),
    createdAt: t.String(),
    sizeBytes: t.Number(),
    kind: t.Union([t.Literal('backup'), t.Literal('pre-restore')], {
      description:
        "'pre-restore': safety copy of the data taken automatically before a restore (only the newest is kept, never pruned by the retention)",
    }),
  });
  export type entry = typeof entry.static;

  export const restoreBody = t.Object({
    backupId: t.Optional(t.String({ description: 'A backup of this server, see GET …/backups' })),
    file: t.Optional(
      t.File({ description: 'Alternative to backupId: a .tar or .tar.gz of the data folder' })
    ),
  });
  export type restoreBody = typeof restoreBody.static;
}
