import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const pixelParty = defineGame({
  id: 'pixel-party',
  name: 'Pixel Party',
  description:
    '69 party mini-games in the browser. Everyone plays on their own device and joins a room by its 4-letter code.',
  category: 'Party',
  image: 'wansors/pixel-party',
  options: t.Object({
    maxPlayers: t.Integer({
      title: 'Max. players per room',
      description: 'Seats per room (every game is built for 12 at most).',
      default: 12,
      minimum: 2,
      maximum: 12,
    }),
  }),
  ports: [],
  http: { port: 3000 },
  memory: () => ({ limitMb: 256 }),
  env: (options) => ({ ROOM_MAX_PLAYERS: String(options.maxPlayers) }),
});
