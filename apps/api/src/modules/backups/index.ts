import { Elysia, status, t } from 'elysia';
import { ContainerModel } from '../container/model';
import { BackupModel } from './model';
import { BackupService } from './service';

const params = t.Object({ id: t.String() });
const backupParams = t.Object({ id: t.String(), backupId: t.String() });

export const backups = new Elysia({ prefix: '/container' })
  .get('/:id/backups', ({ params }) => BackupService.list(params.id), {
    params,
    response: {
      200: t.Array(BackupModel.entry),
      403: ContainerModel.response,
      404: ContainerModel.response,
      500: ContainerModel.response,
    },
    tags: ['Backups'],
  })
  .post(
    '/:id/backups',
    async ({ params, set }) => {
      const entry = await BackupService.create(params.id);
      set.status = 201;
      return entry;
    },
    {
      params,
      response: {
        201: BackupModel.entry,
        403: ContainerModel.response,
        404: ContainerModel.response,
        409: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Backups'],
    }
  )
  .get(
    '/:id/backups/:backupId',
    async ({ params }) => {
      const { path, fileName } = await BackupService.locate(params.id, params.backupId);
      return new Response(Bun.file(path), {
        headers: {
          'Content-Type': 'application/gzip',
          'Content-Disposition': `attachment; filename="${fileName}"`,
        },
      });
    },
    {
      params: backupParams,
      response: {
        400: ContainerModel.response,
        403: ContainerModel.response,
        404: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Backups'],
    }
  )
  .delete(
    '/:id/backups/:backupId',
    async ({ params }) => ({ id: await BackupService.remove(params.id, params.backupId) }),
    {
      params: backupParams,
      response: {
        200: ContainerModel.responseId,
        400: ContainerModel.response,
        403: ContainerModel.response,
        404: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Backups'],
    }
  )
  .post(
    '/:id/restore',
    async ({ params, body }) => {
      if (body.file && body.backupId !== undefined) {
        return status(400, 'Send either backupId or file, not both.');
      }
      if (body.file) await BackupService.restore(params.id, { file: body.file });
      else if (body.backupId !== undefined) {
        await BackupService.restore(params.id, { backupId: body.backupId });
      } else return status(400, 'Send backupId or file.');
      return { id: params.id };
    },
    {
      params,
      body: BackupModel.restoreBody,
      response: {
        200: ContainerModel.responseId,
        400: ContainerModel.response,
        403: ContainerModel.response,
        404: ContainerModel.response,
        409: ContainerModel.response,
        413: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Backups'],
    }
  );
