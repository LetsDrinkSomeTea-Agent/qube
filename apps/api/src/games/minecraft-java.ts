import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';
import type { PlayerList } from './types';
import { minecraftCommon } from './minecraft-shared';

/** Heap plus metaspace, threads and native memory. */
const JAVA_OVERHEAD = 1.25;

/** 'There are 2 of a max of 20 players online: Steve, Alex' (the names part is missing when empty). */
export function parseMinecraftPlayers(output: string): PlayerList {
  const match = /There are (\d+) of a max(?: of)? (\d+) players online:?(.*)/.exec(output);
  if (!match) return { online: [] };
  const online = (match[3] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  return { online, max: Number(match[2]) };
}

export const minecraftJava = defineGame({
  id: 'minecraft-java',
  name: 'Minecraft: Java Edition',
  description: 'Vanilla server or a CurseForge modpack (itzg/minecraft-server).',
  category: 'Sandbox',
  image: 'itzg/minecraft-server',
  options: t.Object({
    type: t.Union([t.Literal('VANILLA'), t.Literal('AUTO_CURSEFORGE')], {
      title: 'Server type',
      description:
        'VANILLA runs the official server, AUTO_CURSEFORGE installs a CurseForge modpack.',
      default: 'VANILLA',
    }),
    version: t.String({
      title: 'Minecraft version',
      description: "Version for VANILLA servers, e.g. '1.21.4' or 'latest'.",
      default: 'latest',
    }),
    cfSlug: t.Optional(
      t.String({
        title: 'CurseForge modpack slug',
        description: 'Slug from the modpack URL (required for AUTO_CURSEFORGE).',
        pattern: '^[a-z0-9][a-z0-9-]*$',
      })
    ),
    memoryMb: t.Integer({
      title: 'Memory (MB)',
      description: 'Java heap size; the container limit is about 25 % higher.',
      default: 4096,
      minimum: 1024,
      maximum: 65536,
    }),
    ...minecraftCommon({ motd: 'Minecraft Server deployed by QUBE', onlineMode: false }),
  }),
  ports: [{ name: 'game', container: 25565, protocol: 'tcp', primary: true }],
  srv: { service: 'minecraft', port: 'game' },
  dataPath: '/data',
  memory: (options) => ({ limitMb: Math.ceil(options.memoryMb * JAVA_OVERHEAD) }),
  requiresSecrets: (options) => (options.type === 'AUTO_CURSEFORGE' ? ['CF_API_KEY'] : []),
  validate: (options) =>
    options.type === 'AUTO_CURSEFORGE' && !options.cfSlug
      ? 'cfSlug: required when type is AUTO_CURSEFORGE'
      : null,
  env: (options, ctx) => ({
    EULA: 'TRUE',
    MEMORY: `${options.memoryMb}M`,
    TZ: options.timezone,
    TYPE: options.type,
    MOTD: options.motd,
    DIFFICULTY: options.difficulty,
    SERVER_NAME: ctx.name,
    ONLINE_MODE: String(options.onlineMode),
    MAX_PLAYERS: String(options.maxPlayers),
    ...(options.seed ? { SEED: options.seed } : {}),
    ...(options.whitelist ? { ENABLE_WHITELIST: 'true', WHITELIST: options.whitelist } : {}),
    ...(options.type === 'VANILLA' ? { VERSION: options.version } : {}),
    ...(options.type === 'AUTO_CURSEFORGE' && options.cfSlug ? { CF_SLUG: options.cfSlug } : {}),
  }),
  console: { command: (input) => ['rcon-cli', ...input.split(' ')] },
  // Pause world saving while the files are copied, so the backup is not a half-written world.
  backup: { before: ['save-off', 'save-all flush'], after: ['save-on'] },
  players: { command: ['rcon-cli', 'list'], parse: parseMinecraftPlayers },
});
