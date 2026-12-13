import { Type as t } from '@sinclair/typebox';
import { requireHostPort } from './ports';
import { defineGame } from './types';

export const satisfactory = defineGame({
  id: 'satisfactory',
  name: 'Satisfactory',
  description:
    'Dedicated server (wolveix/satisfactory-server). Needs a lot of RAM (8-16 GB) and about 10 GB ' +
    'download; the game files are fetched on the first start, which takes a few minutes. ' +
    'Claim the server in the in-game Server Manager right after the start.',
  category: 'Automation',
  image: 'wolveix/satisfactory-server:latest',
  options: t.Object({
    maxPlayers: t.Integer({
      title: 'Max. players',
      description: 'Maximum number of players online at the same time.',
      default: 4,
      minimum: 1,
      maximum: 100,
    }),
    autosaveCount: t.Integer({
      title: 'Autosaves',
      description: 'Number of rotating autosave files that are kept.',
      default: 5,
      minimum: 1,
      maximum: 50,
    }),
    experimental: t.Boolean({
      title: 'Experimental branch',
      description: 'Run the experimental game version; every player needs it, too.',
      default: false,
    }),
  }),
  // The game port serves the game (UDP) and the server API (TCP) on the same number; the messaging
  // port is announced to the clients, so both listen on their host ports (sameAsHost).
  ports: [
    {
      name: 'game',
      container: 7777,
      protocol: 'udp',
      alsoProtocol: 'tcp',
      primary: true,
      sameAsHost: true,
    },
    { name: 'messaging', container: 8888, protocol: 'tcp', sameAsHost: true },
  ],
  // Only the saves, blueprints and server settings: /config/gamefiles (10 GB, downloaded again
  // after the container is re-created) stays out of volume and backups.
  dataPath: '/config/saved',
  memory: () => ({ limitMb: 12288 }),
  // The save is written when the server stops.
  stopTimeoutS: 120,
  env: (options, ctx) => ({
    SERVERGAMEPORT: String(requireHostPort(ctx.hostPorts, 'game')),
    SERVERMESSAGINGPORT: String(requireHostPort(ctx.hostPorts, 'messaging')),
    MAXPLAYERS: String(options.maxPlayers),
    AUTOSAVENUM: String(options.autosaveCount),
    STEAMBETA: String(options.experimental),
  }),
});
