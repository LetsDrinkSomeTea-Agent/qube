import { describe, expect, test } from 'bun:test';
import { Value } from '@sinclair/typebox/value';
import { GAMES, getGame } from '.';
import {
  getDefaultOptions,
  getSecretOptionNames,
  omitSecretOptions,
  parseGameOptions,
} from './options';
import { parseFactorioPlayers } from './factorio';
import { parseMinecraftPlayers } from './minecraft-java';
import { planPortSpecs, protocolsOf } from './ports';
import type { AnyGame, GameContext } from './types';

const ctx: GameContext = {
  name: 'Test Server',
  slug: 'test-server',
  domain: null,
  hostPorts: { game: 7777, messaging: 8888 },
};
const game = (id: string): AnyGame => getGame(id)!;
const parse = (id: string, options: Record<string, unknown> = {}, name = 'Test Server') =>
  parseGameOptions(game(id), options, { name });

function badRequest(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    const response = error as { code: number; response: string };
    expect(response.code).toBe(400);
    return String(response.response);
  }
  throw new Error('expected a 400 error');
}

describe('registry', () => {
  test('contains all eleven games with unique ids', () => {
    const ids = GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(
      [
        'depicture',
        'factorio',
        'minecraft-bedrock',
        'minecraft-java',
        'pixel-party',
        'satisfactory',
        'scribblers',
        'terraria',
        'tosios',
        'valheim',
        'yaygara',
      ].sort()
    );
  });

  test.each(GAMES.map((g) => [g.id, g] as const))('%s: has a usable definition', (_, g) => {
    expect(g.name).not.toBe('');
    expect(g.description).not.toBe('');
    // Connection address needs a primary port, or a web port.
    expect(g.http !== undefined || g.ports.some((p) => p.primary && !p.internal)).toBe(true);
    for (const [key, property] of Object.entries(g.options.properties)) {
      const field = property as { title?: string; description?: string };
      expect(`${key}:${field.title}`).not.toBe(`${key}:undefined`);
      expect(`${key}:${field.description}`).not.toBe(`${key}:undefined`);
    }
  });

  test.each(GAMES.map((g) => [g.id, g] as const))('%s: defaults satisfy the schema', (_, g) => {
    const defaults = getDefaultOptions(g.options);
    const required = g.options.required ?? [];
    for (const key of required) {
      // Fields without a default (e.g. Valheim's password) are filled by the user.
      if (!(key in defaults)) defaults[key] = 'secret-value';
    }
    expect(Value.Check(g.options, defaults)).toBe(true);
  });

  test.each(GAMES.map((g) => [g.id, g] as const))('%s: env uses strings only', (_, g) => {
    const options = parse(g.id, g.id === 'valheim' ? { serverPassword: 'hunter22' } : {});
    for (const value of Object.values(g.env(options, ctx))) expect(typeof value).toBe('string');
  });

  test.each(GAMES.map((g) => [g.id, g] as const))(
    '%s: every password option is marked secret',
    (_, g) => {
      const passwordFields = Object.keys(g.options.properties).filter((name) => /pass/i.test(name));
      expect(getSecretOptionNames(g.options).sort()).toEqual(passwordFields.sort());
    }
  );

  test.each(GAMES.filter((g) => g.backup).map((g) => [g.id, g] as const))(
    '%s: backup commands need a console',
    (_, g) => {
      expect(g.console).toBeDefined();
    }
  );

  test('ports do not overlap within a game', () => {
    for (const g of GAMES) {
      const keys = g.ports.flatMap((p) =>
        protocolsOf(p).flatMap((protocol) =>
          Array.from({ length: p.count ?? 1 }, (_, i) => `${p.container + i}/${protocol}`)
        )
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  test('a port that is not published cannot be sameAsHost', () => {
    for (const g of GAMES) {
      for (const p of g.ports) expect(p.internal && p.sameAsHost).toBeFalsy();
    }
  });

  test.each(GAMES.map((g) => [g.id, g] as const))(
    '%s: a sameAsHost port reaches the image through env',
    (_, g) => {
      const options = parse(g.id, g.id === 'valheim' ? { serverPassword: 'hunter22' } : {});
      const hostPorts = Object.fromEntries(
        g.ports.filter((p) => p.sameAsHost).map((p, i) => [p.name, 40000 + 10 * i])
      );
      const env = Object.values(g.env(options, { ...ctx, hostPorts }));
      for (const port of Object.values(hostPorts)) expect(env).toContain(String(port));
    }
  );
});

describe('secret options', () => {
  test('are named by the schema and left out of the stored options', () => {
    const options = parse('terraria', { password: 'hunter2', maxPlayers: 4 });
    expect(getSecretOptionNames(game('terraria').options)).toEqual(['password']);
    const stored = omitSecretOptions(game('terraria').options, options);
    expect(stored).toMatchObject({ maxPlayers: 4 });
    expect(stored).not.toHaveProperty('password');
  });

  test('a game without passwords has none', () => {
    expect(getSecretOptionNames(game('scribblers').options)).toEqual([]);
  });
});

describe('parseGameOptions', () => {
  test('fills defaults', () => {
    expect(parse('scribblers')).toEqual({ language: 'de_DE', rounds: 5, public: true });
  });

  test('converts strings from forms', () => {
    expect(parse('scribblers', { rounds: '7', public: 'false' })).toMatchObject({
      rounds: 7,
      public: false,
    });
  });

  test('names the field and the reason', () => {
    expect(badRequest(() => parse('scribblers', { rounds: 99 }))).toContain('rounds:');
    expect(badRequest(() => parse('scribblers', { language: 'fr_FR' }))).toBe(
      'language: must be one of de_DE, en_US, es_ES'
    );
  });

  test('reports every invalid field', () => {
    const message = badRequest(() => parse('scribblers', { rounds: 0, language: 'x' }));
    expect(message).toContain('rounds:');
    expect(message).toContain('language:');
  });

  test('rejects unknown options', () => {
    expect(badRequest(() => parse('scribblers', { roundz: 3 }))).toBe('roundz: unknown option');
  });

  test('requires the CurseForge slug for modpacks', () => {
    expect(badRequest(() => parse('minecraft-java', { type: 'AUTO_CURSEFORGE' }))).toContain(
      'cfSlug'
    );
    expect(
      parse('minecraft-java', { type: 'AUTO_CURSEFORGE', cfSlug: 'all-the-mods-10' })
    ).toMatchObject({ cfSlug: 'all-the-mods-10' });
  });

  describe('Valheim password', () => {
    const valheim = (options: Record<string, unknown>, name?: string) =>
      parse('valheim', options, name);

    test('is required', () => {
      expect(badRequest(() => valheim({}))).toContain('serverPassword');
    });

    test('needs at least 5 characters', () => {
      expect(badRequest(() => valheim({ serverPassword: 'abcd' }))).toContain('serverPassword');
      expect(valheim({ serverPassword: 'abcde' })).toMatchObject({ serverPassword: 'abcde' });
    });

    test('must not be part of the server name', () => {
      expect(badRequest(() => valheim({ serverPassword: 'viking' }, 'Our Viking Home'))).toContain(
        'serverPassword'
      );
    });

    test('must not be part of the world name', () => {
      expect(
        badRequest(() => valheim({ serverPassword: 'midgard', worldName: 'Midgard-1' }))
      ).toContain('serverPassword');
    });
  });
});

describe('game definitions', () => {
  test('Java memory limit is the heap plus 25 %', () => {
    const options = parse('minecraft-java', { memoryMb: 1024 });
    expect(game('minecraft-java').memory?.(options)).toEqual({ limitMb: 1280 });
    expect(game('minecraft-java').env(options, ctx)['MEMORY']).toBe('1024M');
  });

  test('Java requires the CurseForge key only for modpacks', () => {
    const java = game('minecraft-java');
    expect(java.requiresSecrets?.(parse('minecraft-java'))).toEqual([]);
    const modpack = parse('minecraft-java', { type: 'AUTO_CURSEFORGE', cfSlug: 'x' });
    expect(java.requiresSecrets?.(modpack)).toEqual(['CF_API_KEY']);
  });

  test('console commands', () => {
    expect(game('minecraft-java').console?.command('say hi')).toEqual(['rcon-cli', 'say', 'hi']);
    expect(game('minecraft-bedrock').console?.command('list')).toEqual(['send-command', 'list']);
    expect(game('factorio').console?.command('/players')).toEqual(['rcon', '/players']);
    expect(game('valheim').console).toBeUndefined();
    expect(game('terraria').console).toBeUndefined();
  });

  test('Valheim publishes a UDP range of two ports', () => {
    expect(game('valheim').ports).toEqual([
      { name: 'game', container: 2456, protocol: 'udp', count: 2, primary: true, sameAsHost: true },
    ]);
  });

  test('Valheim and Factorio listen on the host port', () => {
    const hostPorts = { game: 2500 };
    const valheimEnv = game('valheim').env(parse('valheim', { serverPassword: 'hunter22' }), {
      ...ctx,
      hostPorts,
    });
    expect(valheimEnv['SERVER_PORT']).toBe('2500');
    const factorioEnv = game('factorio').env(parse('factorio'), { ...ctx, hostPorts });
    expect(factorioEnv['PORT']).toBe('2500');
  });

  test('a game fails fast without a host port for a sameAsHost port', () => {
    expect(() => game('factorio').env(parse('factorio'), { ...ctx, hostPorts: {} })).toThrow(
      "no host port for 'game'"
    );
  });

  describe('Satisfactory', () => {
    const satisfactory = game('satisfactory');

    test('publishes the game port on UDP and TCP and the messaging port on TCP, all sameAsHost', () => {
      expect(satisfactory.ports).toEqual([
        {
          name: 'game',
          container: 7777,
          protocol: 'udp',
          alsoProtocol: 'tcp',
          primary: true,
          sameAsHost: true,
        },
        { name: 'messaging', container: 8888, protocol: 'tcp', sameAsHost: true },
      ]);
    });

    test('env gets the host ports and the options', () => {
      const options = parse('satisfactory', { maxPlayers: 10, experimental: true });
      expect(
        satisfactory.env(options, { ...ctx, hostPorts: { game: 7790, messaging: 8890 } })
      ).toEqual({
        SERVERGAMEPORT: '7790',
        SERVERMESSAGINGPORT: '8890',
        MAXPLAYERS: '10',
        AUTOSAVENUM: '5',
        STEAMBETA: 'true',
      });
    });

    test('keeps only the saves in the data volume and has lots of memory and time to stop', () => {
      expect(satisfactory.dataPath).toBe('/config/saved');
      expect(satisfactory.memory?.(parse('satisfactory')).limitMb).toBeGreaterThanOrEqual(8192);
      expect(satisfactory.stopTimeoutS).toBeGreaterThanOrEqual(60);
    });

    test('has no console and no player list', () => {
      expect(satisfactory.console).toBeUndefined();
      expect(satisfactory.players).toBeUndefined();
    });
  });

  test('Factorio keeps RCON internal', () => {
    expect(game('factorio').ports.find((p) => p.name === 'rcon')?.internal).toBe(true);
  });

  test('Terraria passes the password only when set', () => {
    const terraria = game('terraria');
    const open = terraria.cmd?.(parse('terraria')) ?? [];
    expect(open).not.toContain('-password');
    const locked = terraria.cmd?.(parse('terraria', { password: 'pw123' })) ?? [];
    expect(locked.slice(locked.indexOf('-password'))).toEqual(['-password', 'pw123']);
    expect(open).toContain('-autocreate');
  });
});

describe('browser party games', () => {
  const webGames = [
    ['pixel-party', 'wansors/pixel-party', 3000],
    ['yaygara', 'mertskaplan/yaygara', 80],
    ['depicture', 'alxl/depicture', 6465],
    ['tosios', 'halftheopposite/tosios', 3001],
  ] as const;

  test.each(webGames)('%s: web game on %s port %d, no data, no host ports', (id, image, port) => {
    const g = game(id);
    expect(g.image).toBe(image);
    expect(g.http).toEqual({ port });
    expect(g.ports).toEqual([]);
    expect(g.dataPath).toBeUndefined();
    expect(g.memory?.(parse(id)).limitMb).toBeLessThanOrEqual(512);
  });

  test('Pixel Party passes the seats per room', () => {
    expect(game('pixel-party').env(parse('pixel-party'), ctx)).toEqual({ ROOM_MAX_PLAYERS: '12' });
    expect(game('pixel-party').env(parse('pixel-party', { maxPlayers: '6' }), ctx)).toEqual({
      ROOM_MAX_PLAYERS: '6',
    });
    expect(badRequest(() => parse('pixel-party', { maxPlayers: 13 }))).toContain('maxPlayers:');
  });

  test.each(['yaygara', 'depicture', 'tosios'])('%s: needs no options and no env', (id) => {
    expect(game(id).options.properties).toEqual({});
    expect(game(id).env(parse(id), ctx)).toEqual({});
  });
});

describe('planPortSpecs', () => {
  test('web games get a host port only without Traefik', () => {
    expect(planPortSpecs(game('scribblers'), true)).toEqual([]);
    expect(planPortSpecs(game('scribblers'), false)).toEqual([
      { name: 'web', container: 8080, protocol: 'tcp', primary: true },
    ]);
  });

  test('other games keep their ports', () => {
    expect(planPortSpecs(game('terraria'), false)).toEqual(game('terraria').ports);
  });
});

describe('player lists', () => {
  test('only games with a working console client declare one', () => {
    expect(GAMES.filter((g) => g.players).map((g) => g.id)).toEqual(['minecraft-java', 'factorio']);
  });

  test('Minecraft: nobody online', () => {
    expect(parseMinecraftPlayers('There are 0 of a max of 20 players online: \n')).toEqual({
      online: [],
      max: 20,
    });
  });

  test('Minecraft: two players', () => {
    expect(
      parseMinecraftPlayers('There are 2 of a max of 20 players online: Steve, Alex\n')
    ).toEqual({ online: ['Steve', 'Alex'], max: 20 });
  });

  test('Minecraft: older wording without the second "of" and unknown output', () => {
    expect(parseMinecraftPlayers('There are 1 of a max 8 players online: Notch')).toEqual({
      online: ['Notch'],
      max: 8,
    });
    expect(parseMinecraftPlayers('Unknown command')).toEqual({ online: [] });
  });

  test('Factorio: nobody online', () => {
    expect(parseFactorioPlayers('Online players (0):\n\n')).toEqual({ online: [] });
  });

  test('Factorio: names without the online marker', () => {
    expect(parseFactorioPlayers('Online players (2):\n  alice (online)\n  bob (online)\n')).toEqual(
      {
        online: ['alice', 'bob'],
      }
    );
  });
});
