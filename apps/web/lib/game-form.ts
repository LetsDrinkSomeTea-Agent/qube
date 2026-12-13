// Deploy-Formular aus dem JSON-Schema eines Spiels (GET /games). Reiner Kern ohne React und I/O:
// Ein neues Spiel in der API erscheint ohne Web-Code. Spiel-spezifisch ist nur SHOW_WHEN (optional).

import type { GamesModel } from 'api/src/modules/games/model';

export type GameInfo = GamesModel.gameInfo;

export type FieldKind = 'text' | 'password' | 'select' | 'number' | 'slider' | 'switch';
/** Formularwerte: Eingaben (auch Zahlen) als String, nur Schalter als boolean. */
export type FieldValue = string | boolean;
export type FormValues = Record<string, FieldValue>;
export type FieldErrors = Record<string, string>;

export interface Choice {
  /** Originalwert aus dem Schema (const), wird so an die API gesendet. */
  value: string | number;
  label: string;
}

/** Feld nur anzeigen (und dann verlangen), wenn ein anderes Feld einen bestimmten Wert hat. */
export interface ShowWhen {
  field: string;
  equals: string;
}

export interface FieldSpec {
  name: string;
  kind: FieldKind;
  label: string;
  description?: string;
  /** Geheimnis (Passwort): die API gibt den Wert nie zurück; beim Ändern bedeutet leer „behalten“. */
  secret: boolean;
  /** Pflicht im Formular: laut Schema required und ohne Default (oder abhängig eingeblendet). */
  required: boolean;
  defaultValue: FieldValue;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  integer?: boolean;
  step?: number;
  choices?: Choice[];
  showWhen?: ShowWhen;
}

/** Optionale Sichtbarkeitsregeln je Spiel-id; ein Spiel ohne Eintrag zeigt alle Felder. */
const SHOW_WHEN: Record<string, Record<string, ShowWhen>> = {
  'minecraft-java': { cfSlug: { field: 'type', equals: 'AUTO_CURSEFORGE' } },
};

const PASSWORD_NAME = /pass(word)?$/i;
const SLIDER_NAME = /memory/i;
const COARSE_STEP = 256;
const COARSE_RANGE = 4096;

interface JsonProperty {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  format?: string;
  secret?: boolean;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  anyOf?: { const?: unknown; title?: string }[];
}

interface JsonObjectSchema {
  properties?: Record<string, JsonProperty>;
  required?: string[];
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** 'peaceful' -> 'Peaceful'; Bezeichner wie 'AUTO_CURSEFORGE' bleiben unverändert. */
const choiceLabel = (value: string | number) =>
  typeof value === 'string' && /^[a-z]+$/.test(value) ? capitalize(value) : String(value);

/** anyOf aus const-Literalen (TypeBox-Union) -> Auswahl; null, wenn irgendeine Variante keine ist. */
function readChoices(anyOf: JsonProperty['anyOf']): Choice[] | null {
  if (!anyOf || anyOf.length === 0) return null;
  const choices: Choice[] = [];
  for (const variant of anyOf) {
    if (typeof variant.const !== 'string' && typeof variant.const !== 'number') return null;
    choices.push({ value: variant.const, label: variant.title ?? choiceLabel(variant.const) });
  }
  return choices;
}

function pickKind(name: string, property: JsonProperty, hasChoices: boolean): FieldKind | null {
  if (hasChoices) return 'select';
  switch (property.type) {
    case 'boolean':
      return 'switch';
    case 'integer':
    case 'number': {
      const bounded = property.minimum !== undefined && property.maximum !== undefined;
      return property.type === 'integer' && bounded && SLIDER_NAME.test(name) ? 'slider' : 'number';
    }
    case 'string':
      return property.secret || property.format === 'password' || PASSWORD_NAME.test(name)
        ? 'password'
        : 'text';
    default:
      return null; // shortcut: Arrays/Objekte werden nicht gerendert, die API setzt dann den Default
  }
}

function defaultValueOf(kind: FieldKind, property: JsonProperty): FieldValue {
  if (kind === 'switch') return property.default === true;
  return property.default === undefined || property.default === null
    ? ''
    : String(property.default);
}

function sliderStep({ minimum = 0, maximum = 0 }: JsonProperty) {
  return maximum - minimum >= COARSE_RANGE ? COARSE_STEP : 1;
}

function toField(
  gameId: string,
  name: string,
  property: JsonProperty,
  requiredNames: string[]
): FieldSpec | null {
  const choices = readChoices(property.anyOf);
  const kind = pickKind(name, property, choices !== null);
  if (!kind) return null;

  const showWhen = SHOW_WHEN[gameId]?.[name];
  const requiredBySchema = requiredNames.includes(name) && property.default === undefined;
  return {
    name,
    kind,
    label: property.title ?? name,
    description: property.description,
    secret: property.secret === true,
    required: requiredBySchema || showWhen !== undefined,
    defaultValue: defaultValueOf(kind, property),
    pattern: property.pattern,
    minLength: property.minLength,
    maxLength: property.maxLength,
    minimum: property.minimum,
    maximum: property.maximum,
    integer: property.type === 'integer',
    step: kind === 'slider' ? sliderStep(property) : undefined,
    choices: choices ?? undefined,
    showWhen,
  };
}

/** Felder in Schema-Reihenfolge; nicht darstellbare Typen entfallen. */
export function buildFields(game: Pick<GameInfo, 'id' | 'options'>): FieldSpec[] {
  const schema = game.options as JsonObjectSchema;
  const requiredNames = schema.required ?? [];
  return Object.entries(schema.properties ?? {}).flatMap(([name, property]) => {
    const field = toField(game.id, name, property, requiredNames);
    return field ? [field] : [];
  });
}

export function initialValues(fields: FieldSpec[], overrides: FormValues = {}): FormValues {
  const values = Object.fromEntries(fields.map((field) => [field.name, field.defaultValue]));
  return { ...values, ...overrides };
}

const KEEP_SECRET_HINT = 'Leave empty to keep the current value.';

/**
 * Felder für das Ändern eines vorhandenen Servers: Geheimnisse sind nie Pflicht (leer = bisherigen
 * Wert behalten) und sagen das in der Beschreibung.
 */
export const forEditing = (fields: FieldSpec[]): FieldSpec[] =>
  fields.map((field) =>
    field.secret
      ? {
          ...field,
          required: false,
          description: [field.description, KEEP_SECRET_HINT].filter(Boolean).join(' '),
        }
      : field
  );

/** Formularwerte aus den gespeicherten Optionen eines Servers (GET /container/:id/options). */
export function optionsToValues(fields: FieldSpec[], options: Record<string, unknown>): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    const stored = options[field.name];
    if (stored === undefined || stored === null) continue;
    values[field.name] = typeof stored === 'boolean' ? stored : String(stored);
  }
  return initialValues(fields, values);
}

export const isVisible = (field: FieldSpec, values: FormValues) =>
  !field.showWhen || values[field.showWhen.field] === field.showWhen.equals;

const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;

function validateNumber(field: FieldSpec, text: string): string | null {
  if (!NUMBER_TEXT.test(text)) return 'Enter a number';
  const value = Number(text);
  if (field.integer && !Number.isInteger(value)) return 'Enter a whole number';
  if (field.minimum !== undefined && value < field.minimum) {
    return `Must be at least ${field.minimum}`;
  }
  if (field.maximum !== undefined && value > field.maximum) {
    return `Must be at most ${field.maximum}`;
  }
  return null;
}

function matchesPattern(pattern: string, text: string): boolean {
  try {
    return new RegExp(pattern).test(text);
  } catch {
    return true; // shortcut: Muster, das JS nicht versteht, prüft nur der Server
  }
}

function validateText(field: FieldSpec, text: string): string | null {
  if (field.minLength !== undefined && text.length < field.minLength) {
    return `Must be at least ${field.minLength} characters`;
  }
  if (field.maxLength !== undefined && text.length > field.maxLength) {
    return `Must be at most ${field.maxLength} characters`;
  }
  if (field.pattern && !matchesPattern(field.pattern, text)) return 'Invalid format';
  return null;
}

export function validateField(field: FieldSpec, value: FieldValue): string | null {
  if (typeof value === 'boolean') return null;
  if (value.trim() === '') return field.required ? 'Required' : null;
  return field.kind === 'number' || field.kind === 'slider'
    ? validateNumber(field, value.trim())
    : validateText(field, value);
}

/** Fehler je sichtbarem Feld; leer = gültig. */
export function validateFields(fields: FieldSpec[], values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of fields) {
    if (!isVisible(field, values)) continue;
    const message = validateField(field, values[field.name]);
    if (message) errors[field.name] = message;
  }
  return errors;
}

/** Optionen für POST /servers: nur sichtbare Felder, leere optionale Felder entfallen. */
export function toOptions(fields: FieldSpec[], values: FormValues): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.name];
    if (!isVisible(field, values)) continue;
    if (typeof value === 'boolean') options[field.name] = value;
    else if (value.trim() === '') continue;
    else if (field.kind === 'number' || field.kind === 'slider')
      options[field.name] = Number(value);
    else if (field.kind === 'select') {
      options[field.name] = field.choices?.find((choice) => String(choice.value) === value)?.value;
    } else options[field.name] = value;
  }
  return options;
}

export interface ServerErrors {
  /** Meldungen zu bekannten Feldern (Servername, Subdomain oder Option). */
  fields: FieldErrors;
  /** Alles andere, z. B. Netzfehler oder Regeln über mehrere Felder. */
  general: string[];
}

/** Die API meldet 400 als Klartext `feld: grund; feld2: grund`. */
export function parseServerError(message: string, knownFields: string[]): ServerErrors {
  const result: ServerErrors = { fields: {}, general: [] };
  for (const part of message.split('; ')) {
    const separator = part.indexOf(': ');
    const field = separator > 0 ? part.slice(0, separator) : '';
    if (knownFields.includes(field)) result.fields[field] = part.slice(separator + 2);
    else result.general.push(part);
  }
  return result;
}

/** Minecraft verlangt die Zustimmung zur EULA, bevor der Server startet. */
export const requiresEula = (gameId: string) => gameId.startsWith('minecraft');

/**
 * Arbeitsspeicher, den der Server voraussichtlich braucht: die Speicher-Option des Formulars,
 * sonst der Standard des Spiels; undefined, wenn keines von beidem bekannt ist.
 */
export function requiredMemoryMb(
  game: Pick<GameInfo, 'defaultMemoryMb'>,
  fields: FieldSpec[],
  values: FormValues
): number | undefined {
  const memoryField = fields.find(
    (field) => field.kind === 'slider' && SLIDER_NAME.test(field.name)
  );
  const value = memoryField ? values[memoryField.name] : undefined;
  if (typeof value === 'string' && NUMBER_TEXT.test(value.trim())) return Number(value);
  return game.defaultMemoryMb;
}
