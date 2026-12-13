import { status } from 'elysia';
import { getSecretOptionNames } from '../../games/options';
import type { AnyGame, GameContext } from '../../games/types';

type Values = Record<string, unknown>;

const placeholderOf = (name: string) => `__qube_secret_${name}__`;

/** Docker's `NAME=value` list as a map, secrets included (unlike parseEnvironment). */
export function readRawEnvironment(envList: string[]): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const entry of envList) {
    const separator = entry.indexOf('=');
    if (separator > 0) environment[entry.slice(0, separator)] = entry.slice(separator + 1);
  }
  return environment;
}

/** The part of `actual` that stands where `placeholder` stands in `derived`; null if they differ otherwise. */
function extractValue(derived: string, actual: string, placeholder: string): string | null {
  const at = derived.indexOf(placeholder);
  if (at < 0) return null;
  const before = derived.slice(0, at);
  const after = derived.slice(at + placeholder.length);
  const fits =
    actual.length >= before.length + after.length &&
    actual.startsWith(before) &&
    actual.endsWith(after);
  return fits ? actual.slice(before.length, actual.length - after.length) : null;
}

/**
 * Reads the current value of secret options back from a running setup. Secrets are not stored
 * anywhere but in the container's env/cmd, in whatever form the game's `env()` and `cmd()` put
 * them. So the game builds env and cmd once more with placeholders for the secrets, and the values
 * are cut out of the real ones at the places where the placeholders ended up.
 * Throws 400 for a secret that cannot be found; the user has to enter it again.
 */
export function recoverSecrets(params: {
  game: AnyGame;
  /** Options as stored in the label, without secrets. */
  options: Values;
  /** Names of the secrets that were set. */
  names: string[];
  ctx: GameContext;
  env: Record<string, string>;
  cmd: string[];
}): Record<string, string> {
  const { game, options, names, ctx, env, cmd } = params;
  if (names.length === 0) return {};

  const withPlaceholders = {
    ...options,
    ...Object.fromEntries(names.map((name) => [name, placeholderOf(name)])),
  };
  const derivedEnv = game.env(withPlaceholders, ctx);
  const derivedCmd = game.cmd?.(withPlaceholders) ?? [];

  const pairs: [string, string][] = [
    ...Object.entries(derivedEnv).flatMap(([key, value]): [string, string][] =>
      env[key] === undefined ? [] : [[value, env[key]]]
    ),
    ...(derivedCmd.length === cmd.length
      ? derivedCmd.map((value, index): [string, string] => [value, cmd[index]!])
      : []),
  ];

  const recovered: Record<string, string> = {};
  for (const name of names) {
    for (const [derived, actual] of pairs) {
      const value = extractValue(derived, actual, placeholderOf(name));
      if (value !== null) {
        recovered[name] = value;
        break;
      }
    }
    if (recovered[name] === undefined) {
      throw status(400, `${name}: the current value cannot be kept, please enter it again`);
    }
  }
  return recovered;
}

/**
 * The submitted options with every secret that was left empty replaced by its current value.
 * A non-empty submitted secret wins.
 */
export function fillSecrets(
  game: AnyGame,
  submitted: Values,
  current: Record<string, string>
): Values {
  const filled = { ...submitted };
  for (const name of getSecretOptionNames(game.options)) {
    const value = filled[name];
    const isEmpty = value === undefined || value === null || value === '';
    if (isEmpty && current[name] !== undefined) filled[name] = current[name];
    if (isEmpty && current[name] === undefined) delete filled[name];
  }
  return filled;
}
