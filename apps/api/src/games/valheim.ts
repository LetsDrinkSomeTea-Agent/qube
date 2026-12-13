import { Type as t } from '@sinclair/typebox';
import { requireHostPort } from './ports';
import { defineGame } from './types';

const MIN_PASSWORD_LENGTH = 5;

export const valheim = defineGame({
  id: 'valheim',
  name: 'Valheim',
  description:
    'Dedicated server (community-valheim-tools/valheim-server). Needs about 4 GB RAM and 1 GB download.',
  category: 'Survival',
  image: 'ghcr.io/community-valheim-tools/valheim-server',
  options: t.Object({
    worldName: t.String({
      title: 'World name',
      description: 'Name of the world; letters, digits, spaces, - and _.',
      default: 'Dedicated',
      pattern: '^[A-Za-z0-9 _-]{1,30}$',
    }),
    serverPassword: t.String({
      title: 'Server password',
      description: `At least ${MIN_PASSWORD_LENGTH} characters; must not be part of the server or world name.`,
      minLength: MIN_PASSWORD_LENGTH,
      maxLength: 64,
      secret: true,
    }),
    public: t.Boolean({
      title: 'List in server browser',
      description: 'Players can find the server in the in-game list; otherwise join via address.',
      default: false,
    }),
  }),
  // Game port plus query port. The port is announced to the Steam server browser, so it must be
  // the one on the host (sameAsHost, SERVER_PORT).
  ports: [
    { name: 'game', container: 2456, protocol: 'udp', count: 2, primary: true, sameAsHost: true },
  ],
  dataPath: '/config',
  memory: () => ({ limitMb: 4096 }),
  // Saving the world on shutdown can take a while.
  stopTimeoutS: 120,
  validate: (options, ctx) => {
    const password = options.serverPassword.toLowerCase();
    const clash = [ctx.name, options.worldName].some((name) =>
      name.toLowerCase().includes(password)
    );
    return clash ? 'serverPassword: must not be contained in the server name or world name' : null;
  },
  env: (options, ctx) => ({
    SERVER_NAME: ctx.name,
    SERVER_PORT: String(requireHostPort(ctx.hostPorts, 'game')),
    WORLD_NAME: options.worldName,
    SERVER_PASS: options.serverPassword,
    SERVER_PUBLIC: String(options.public),
  }),
});
