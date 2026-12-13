import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const tosios = defineGame({
  id: 'tosios',
  name: 'TOSIOS',
  description:
    'Top-down multiplayer arena shooter (deathmatch, team deathmatch), up to 16 players per room. Everyone plays on their own device with keyboard and mouse.',
  category: 'Action',
  image: 'halftheopposite/tosios',
  options: t.Object({}),
  ports: [],
  http: { port: 3001 },
  memory: () => ({ limitMb: 256 }),
  env: () => ({}),
});
