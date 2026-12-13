import { Elysia } from 'elysia';
import { ContainerModel } from '../container/model';
import { SystemModel } from './model';
import { SystemService } from './service';

export const system = new Elysia({ prefix: '/system' }).get('/', () => SystemService.getInfo(), {
  response: { 200: SystemModel.info, 500: ContainerModel.response },
  tags: ['System'],
});
