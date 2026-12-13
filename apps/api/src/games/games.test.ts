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
import { planPortSpecs } from './ports';
import type { AnyGame, GameContext } from './types';

const ctx: GameContext = { name: 'Test Server', slug: 'test-server', domain: null, hostPorts: {} };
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
  test('contains the six games with unique ids', () => {
    const ids = GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(
      [
        'factorio',
        'minecraft-bedrock',
        'minecraft-java',
        'scribblers',
        'terraria',
        'valheim',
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
        Array.from({ length: p.count ?? 1 }, (_, i) => `${p.container + i}/${p.protocol}`)
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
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
      { name: 'game', container: 2456, protocol: 'udp', count: 2, primary: true },
    ]);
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
