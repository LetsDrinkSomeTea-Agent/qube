import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const depicture = defineGame({
  id: 'depicture',
  name: 'Depicture',
  description:
    'Telephone with pictures: draw a prompt, guess the drawing of another player, repeat. Everyone plays on their own device.',
  category: 'Party',
  image: 'alxl/depicture',
  options: t.Object({}),
  ports: [],
  http: { port: 6465 },
  memory: () => ({ limitMb: 256 }),
  env: () => ({}),
});
