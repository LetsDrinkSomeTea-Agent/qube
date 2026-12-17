import { Elysia } from 'elysia';
import { ContainerModel } from '../container/model';
import { TunnelModel } from './model';
import { TunnelService } from './service';

const errors = { 409: ContainerModel.response, 500: ContainerModel.response };

export const tunnel = new Elysia()
  .get('/tunnel', () => TunnelService.get(), {
    response: { 200: TunnelModel.status, 500: ContainerModel.response },
    tags: ['Tunnel'],
  })
  .put('/tunnel', ({ body }) => TunnelService.save(body), {
    body: TunnelModel.saveBody,
    response: { 200: TunnelModel.status, 400: ContainerModel.response, ...errors },
    tags: ['Tunnel'],
  })
  .delete('/tunnel', () => TunnelService.remove(), {
    response: { 200: TunnelModel.status, ...errors },
    tags: ['Tunnel'],
  });
