import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';
import { minecraftCommon } from './minecraft-shared';

export const minecraftBedrock = defineGame({
  id: 'minecraft-bedrock',
  name: 'Minecraft: Bedrock Edition',
  description: 'For consoles, phones and Windows 10/11 (itzg/minecraft-bedrock-server).',
  category: 'Sandbox',
  image: 'itzg/minecraft-bedrock-server',
  options: t.Object({
    version: t.String({
      title: 'Minecraft version',
      description: "Server version, e.g. '1.21.50.07' or 'LATEST'.",
      default: 'LATEST',
    }),
    ...minecraftCommon({ motd: 'Minecraft Bedrock Server deployed by QUBE', onlineMode: true }),
  }),
  ports: [{ name: 'game', container: 19132, protocol: 'udp', primary: true }],
  dataPath: '/data',
  env: (options, ctx) => ({
    EULA: 'TRUE',
    TZ: options.timezone,
    SERVER_NAME: ctx.name,
    MOTD: options.motd,
    DIFFICULTY: options.difficulty,
    VERSION: options.version,
    ONLINE_MODE: String(options.onlineMode),
    MAX_PLAYERS: String(options.maxPlayers),
    ...(options.seed ? { LEVEL_SEED: options.seed } : {}),
    ...(options.whitelist ? { ALLOW_LIST: 'true', ALLOW_LIST_USERS: options.whitelist } : {}),
  }),
  console: { command: (input) => ['send-command', ...input.split(' ')] },
});
