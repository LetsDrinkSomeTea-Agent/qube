import { Type as t } from '@sinclair/typebox';
import { requireHostPort } from './ports';
import { defineGame } from './types';
import type { PlayerList } from './types';

/** 'Online players (2):' followed by one '  name (online)' line per player. */
export function parseFactorioPlayers(output: string): PlayerList {
  const online = output
    .split('\n')
    .slice(1)
    .map((line) => line.replace(/\s*\(online\)\s*$/, '').trim())
    .filter(Boolean);
  return { online };
}

export const factorio = defineGame({
  id: 'factorio',
  name: 'Factorio',
  description: 'Dedicated server (factoriotools/factorio); a new map is generated automatically.',
  category: 'Automation',
  image: 'factoriotools/factorio:stable',
  options: t.Object({
    preset: t.Union(
      [
        t.Literal('default'),
        t.Literal('rich-resources'),
        t.Literal('marathon'),
        t.Literal('death-world'),
        t.Literal('death-world-marathon'),
        t.Literal('rail-world'),
        t.Literal('ribbon-world'),
        t.Literal('lakes'),
        t.Literal('island'),
      ],
      {
        title: 'Map preset',
        description: 'Map generation preset (applied only when the map is first created).',
        default: 'default',
      }
    ),
    spaceAge: t.Boolean({
      title: 'Space Age DLC',
      description: 'Enable the Space Age expansion; every player needs the DLC.',
      default: false,
    }),
  }),
  ports: [
    { name: 'game', container: 34197, protocol: 'udp', primary: true, sameAsHost: true },
    { name: 'rcon', container: 27015, protocol: 'tcp', internal: true },
  ],
  dataPath: '/factorio',
  memory: () => ({ limitMb: 2048 }),
  env: (options, ctx) => ({
    PORT: String(requireHostPort(ctx.hostPorts, 'game')),
    DLC_SPACE_AGE: String(options.spaceAge),
    ...(options.preset === 'default' ? {} : { PRESET: options.preset }),
  }),
  // The image ships an `rcon` client that reads the generated password file.
  console: { command: (input) => ['rcon', input] },
  players: { command: ['rcon', '/players online'], parse: parseFactorioPlayers },
});
