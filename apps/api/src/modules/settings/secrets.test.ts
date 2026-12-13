import { describe, expect, test } from 'bun:test';
import { getGame } from '../../games';
import { omitSecretOptions } from '../../games/options';
import type { GameContext } from '../../games/types';
import { buildContainerSpec } from '../servers/spec';
import { fillSecrets, readRawEnvironment, recoverSecrets } from './secrets';

const ctx: GameContext = { name: 'S', slug: null, domain: null, hostPorts: { game: 7777 } };
const terraria = getGame('terraria')!;
const valheim = getGame('valheim')!;

const specInput = (game: typeof terraria, options: Record<string, unknown>) => ({
  game,
  options,
  secrets: {},
  name: 'S',
  image: 'img',
  slug: null,
  domain: null,
  traefik: false,
  network: 'qube-server-network',
  hostPorts: { game: 7777 },
});

describe('recoverSecrets', () => {
  test('finds a password that is a command line argument (Terraria)', () => {
    const options = {
      worldName: 'W',
      worldSize: 'small',
      difficulty: 'classic',
      maxPlayers: 8,
      password: 'hunter2',
    };
    const spec = buildContainerSpec(specInput(terraria, options));
    const recovered = recoverSecrets({
      game: terraria,
      options: omitSecretOptions(terraria.options, options),
      names: ['password'],
      ctx,
      env: spec.env,
      cmd: spec.cmd!,
    });
    expect(recovered).toEqual({ password: 'hunter2' });
  });

  test('finds a password that is an environment variable (Valheim)', () => {
    const options = { worldName: 'W', serverPassword: 'sup3r secret!', public: false };
    const spec = buildContainerSpec(specInput(valheim, options));
    const recovered = recoverSecrets({
      game: valheim,
      options: omitSecretOptions(valheim.options, options),
      names: ['serverPassword'],
      ctx,
      env: { ...spec.env, PATH: '/usr/bin' },
      cmd: [],
    });
    expect(recovered).toEqual({ serverPassword: 'sup3r secret!' });
  });

  test('a password that contains the option names or looks like an argument survives', () => {
    const options = {
      worldName: 'W',
      worldSize: 'small',
      difficulty: 'classic',
      maxPlayers: 8,
      password: '-world x',
    };
    const spec = buildContainerSpec(specInput(terraria, options));
    expect(
      recoverSecrets({
        game: terraria,
        options: omitSecretOptions(terraria.options, options),
        names: ['password'],
        ctx,
        env: {},
        cmd: spec.cmd!,
      })
    ).toEqual({ password: '-world x' });
  });

  test('nothing to do without secrets', () => {
    expect(
      recoverSecrets({ game: terraria, options: {}, names: [], ctx, env: {}, cmd: [] })
    ).toEqual({});
  });

  test('fails with the field name when the value is not where the game puts it', () => {
    try {
      recoverSecrets({
        game: valheim,
        options: { worldName: 'W', public: false },
        names: ['serverPassword'],
        ctx,
        env: {},
        cmd: [],
      });
      throw new Error('expected an error');
    } catch (error) {
      expect(error).toMatchObject({ code: 400 });
      expect(String((error as { response: string }).response)).toContain('serverPassword');
    }
  });
});

describe('fillSecrets', () => {
  test('an empty secret takes the current value', () => {
    expect(fillSecrets(terraria, { maxPlayers: 4, password: '' }, { password: 'old' })).toEqual({
      maxPlayers: 4,
      password: 'old',
    });
    expect(fillSecrets(terraria, { maxPlayers: 4 }, { password: 'old' })).toEqual({
      maxPlayers: 4,
      password: 'old',
    });
  });

  test('a new secret wins', () => {
    expect(fillSecrets(terraria, { password: 'new' }, { password: 'old' })).toEqual({
      password: 'new',
    });
  });

  test('an empty secret without a current value is dropped', () => {
    expect(fillSecrets(terraria, { maxPlayers: 4, password: '' }, {})).toEqual({ maxPlayers: 4 });
  });
});

test('readRawEnvironment keeps secrets and values with "="', () => {
  expect(readRawEnvironment(['A=1', 'SERVER_PASS=x=y', 'broken', '=x'])).toEqual({
    A: '1',
    SERVER_PASS: 'x=y',
  });
});
