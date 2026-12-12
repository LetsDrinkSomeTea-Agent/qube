import { Elysia } from 'elysia';
import { ContainerModel } from '../container/model';
import { ServerModel } from './model';
import { ServerService } from './service';

export const servers = new Elysia({ prefix: '/servers' }).post(
  '/',
  async ({ body, set }) => {
    const info = await ServerService.deploy(body);
    set.status = 201;
    return info;
  },
  {
    body: ServerModel.createBody,
    response: {
      201: ContainerModel.containerInfo,
      400: ContainerModel.response,
      404: ContainerModel.response,
      409: ContainerModel.response,
      500: ContainerModel.response,
    },
    tags: ['Servers'],
  }
);
