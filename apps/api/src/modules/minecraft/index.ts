import { Elysia, t } from 'elysia';
import { ContainerService } from '../container/service';
import { ContainerModel } from '../container/model';
import { MinecraftModel } from './model';
import { MinecraftService } from './service';

export const minecraft = new Elysia({ prefix: '/minecraft' })
  .post(
    '/new',
    async ({ body }) => {
      const containerParams = await MinecraftService.buildMinecraftParams(body);
      return ContainerService.createContainer(containerParams);
    },
    {
      body: MinecraftModel.createBody,
      response: {
        201: ContainerModel.containerInfo,
        400: MinecraftModel.response,
        500: MinecraftModel.response,
      },
      tags: ['Minecraft', 'Games'],
    }
  )
  .post(
    '/:id/command',
    async ({ params, body }) => {
      const cmd = await MinecraftService.buildConsoleCommand(params.id, body.cmd);
      return ContainerService.execInContainer(params.id, cmd);
    },
    {
      body: MinecraftModel.commandBody,
      params: t.Object({
        id: t.String(),
      }),
      response: {
        200: MinecraftModel.commandResponse,
        400: MinecraftModel.response,
        403: MinecraftModel.response,
        404: MinecraftModel.response,
        500: MinecraftModel.response,
      },
      tags: ['Minecraft'],
    }
  )
  .post(
    '/:id/files',
    async ({ params, body }) => {
      await ContainerService.putFiles(params.id, MinecraftModel.pathInContainer, body.files);
      return {
        id: params.id,
      };
    },
    {
      params: t.Object({
        id: t.String(),
      }),
      body: t.Object({
        files: t.Files(),
      }),
      response: {
        200: MinecraftModel.responseId,
        400: MinecraftModel.response,
        500: MinecraftModel.response,
      },
      tags: ['Minecraft'],
    }
  );
