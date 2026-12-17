import { Elysia } from 'elysia';
import { ContainerModel } from '../container/model';
import { SetupModel } from './model';
import { SetupService } from './service';

export const setup = new Elysia()
  .get('/setup', () => SetupService.get(), {
    response: { 200: SetupModel.status, 500: ContainerModel.response },
    tags: ['Setup'],
  })
  .put('/setup', ({ body }) => SetupService.update(body), {
    body: SetupModel.updateBody,
    response: { 200: SetupModel.status, 500: ContainerModel.response },
    tags: ['Setup'],
  });
