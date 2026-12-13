import { Elysia, t } from 'elysia';
import { ContainerModel } from '../container/model';
import { ServerModel } from '../servers/model';
import { SettingsModel } from './model';
import { SettingsService } from './service';

const params = t.Object({ id: t.String() });

export const settings = new Elysia({ prefix: '/container' })
  .get('/:id/options', ({ params }) => SettingsService.getOptions(params.id), {
    params,
    response: {
      200: SettingsModel.current,
      403: ContainerModel.response,
      404: ContainerModel.response,
      409: ContainerModel.response,
      500: ContainerModel.response,
    },
    tags: ['Container'],
  })
  .put(
    '/:id/options',
    async ({ params, body, set }) => {
      const accepted = await SettingsService.update(params.id, body);
      set.status = 202;
      return accepted;
    },
    {
      params,
      body: SettingsModel.updateBody,
      response: {
        202: ServerModel.deployAccepted,
        400: ContainerModel.response,
        403: ContainerModel.response,
        404: ContainerModel.response,
        409: ContainerModel.response,
        500: ContainerModel.response,
      },
      tags: ['Container'],
    }
  );
