import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

const WORLD_SIZES = { small: 1, medium: 2, large: 3 };
const DIFFICULTIES = { classic: 0, expert: 1, master: 2, journey: 3 };
const WORLDS_PATH = '/root/.local/share/Terraria/Worlds';

export const terraria = defineGame({
  id: 'terraria',
  name: 'Terraria',
  description: 'Vanilla dedicated server (ryshe/terraria); the world is created automatically.',
  category: 'Sandbox',
  image: 'ryshe/terraria:vanilla-latest',
  options: t.Object({
    worldName: t.String({
      title: 'World name',
      description: 'Name of the world; letters, digits, spaces, - and _.',
      default: 'World',
      pattern: '^[A-Za-z0-9 _-]{1,30}$',
    }),
    worldSize: t.Union([t.Literal('small'), t.Literal('medium'), t.Literal('large')], {
      title: 'World size',
      description: 'Size of the new world (ignored once the world exists).',
      default: 'medium',
    }),
    difficulty: t.Union(
      [t.Literal('classic'), t.Literal('expert'), t.Literal('master'), t.Literal('journey')],
      {
        title: 'Difficulty',
        description: 'Difficulty of the new world (ignored once the world exists).',
        default: 'classic',
      }
    ),
    maxPlayers: t.Integer({
      title: 'Max. players',
      description: 'Maximum number of players online at the same time.',
      default: 8,
      minimum: 1,
      maximum: 255,
    }),
    password: t.Optional(
      t.String({
        title: 'Server password',
        description: 'Players must enter it to join. Empty = open server.',
        maxLength: 64,
        secret: true,
      })
    ),
  }),
  ports: [{ name: 'game', container: 7777, protocol: 'tcp', primary: true }],
  dataPath: WORLDS_PATH,
  memory: () => ({ limitMb: 1536 }),
  env: () => ({}),
  // The password is an argument because the image reads no environment variable for it.
  cmd: (options) => [
    '-world',
    `${WORLDS_PATH}/${options.worldName.replaceAll(' ', '_')}.wld`,
    '-autocreate',
    String(WORLD_SIZES[options.worldSize]),
    '-worldname',
    options.worldName,
    '-difficulty',
    String(DIFFICULTIES[options.difficulty]),
    '-maxplayers',
    String(options.maxPlayers),
    ...(options.password ? ['-password', options.password] : []),
  ],
});
