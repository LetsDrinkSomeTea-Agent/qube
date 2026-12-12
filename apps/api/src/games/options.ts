import { Value } from '@sinclair/typebox/value';
import type { Static, TObject, TSchema } from '@sinclair/typebox';
import { status } from 'elysia';
import type { AnyGame } from './types';

type Options = Static<TObject>;

/** Lists the allowed values for a union of literals, which TypeBox only reports as "union value". */
function describeChoices(property: TSchema | undefined): string | null {
  const variants = property && 'anyOf' in property ? (property.anyOf as TSchema[]) : [];
  const values = variants.flatMap((variant) => ('const' in variant ? [String(variant.const)] : []));
  return values.length > 0 && values.length === variants.length ? values.join(', ') : null;
}

function describeErrors(schema: TObject, value: unknown): string[] {
  const messages = new Map<string, string>();
  for (const error of Value.Errors(schema, value)) {
    const field = error.path.replace(/^\//, '') || 'options';
    if (messages.has(field)) continue;
    const choices = describeChoices(schema.properties[field]);
    messages.set(field, `${field}: ${choices ? `must be one of ${choices}` : error.message}`);
  }
  return [...messages.values()];
}

function findUnknownOptions(schema: TObject, input: Record<string, unknown>): string[] {
  return Object.keys(input)
    .filter((key) => !(key in schema.properties))
    .map((key) => `${key}: unknown option`);
}

/** The option values a user gets without entering anything (defaults of the schema). */
export function getDefaultOptions(schema: TObject): Options {
  return Value.Default(schema, {}) as Options;
}

/**
 * Fills defaults, converts strings ("5" -> 5), and validates against the game's schema.
 * Throws 400 with one `field: reason` entry per invalid option.
 */
export function parseGameOptions(
  game: AnyGame,
  input: Record<string, unknown> = {},
  ctx: { name: string }
): Options {
  const problems = findUnknownOptions(game.options, input);
  if (problems.length > 0) throw status(400, problems.join('; '));

  const options = Value.Convert(game.options, Value.Default(game.options, structuredClone(input)));
  if (!Value.Check(game.options, options)) {
    throw status(400, describeErrors(game.options, options).join('; '));
  }

  const rule = game.validate?.(options as Options, ctx);
  if (rule) throw status(400, rule);
  return options as Options;
}
