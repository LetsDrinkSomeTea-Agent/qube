import { Elysia, t } from 'elysia';
import { ContainerModel } from '../container/model';
import { AutomationModel } from './model';
import { AutomationService } from './service';

const params = t.Object({ id: t.String() });
const errors = {
  403: ContainerModel.response,
  404: ContainerModel.response,
  500: ContainerModel.response,
};

export const automation = new Elysia({ prefix: '/container' })
  .get('/:id/automation', ({ params }) => AutomationService.get(params.id), {
    params,
    response: { 200: AutomationModel.response, ...errors },
    tags: ['Automation'],
  })
  .put('/:id/automation', ({ params, body }) => AutomationService.update(params.id, body), {
    params,
    body: AutomationModel.automation,
    response: { 200: AutomationModel.response, 400: ContainerModel.response, ...errors },
    tags: ['Automation'],
  })
  .delete('/:id/automation', ({ params }) => AutomationService.reset(params.id), {
    params,
    response: { 200: AutomationModel.response, ...errors },
    tags: ['Automation'],
  });
