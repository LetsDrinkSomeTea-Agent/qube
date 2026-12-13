import { describe, expect, test } from 'bun:test';
import { GAMES } from 'api/src/games';
import {
  buildFields,
  forEditing,
  initialValues,
  isVisible,
  optionsToValues,
  parseServerError,
  requiredMemoryMb,
  requiresEula,
  toOptions,
  validateFields,
  type FieldSpec,
  type GameInfo,
} from './game-form';

const game = (id: string, properties: Record<string, unknown>, required: string[] = []) =>
  ({ id, options: { type: 'object', properties, required } }) as unknown as GameInfo;

const fieldOf = (fields: FieldSpec[], name: string) => {
  const field = fields.find((candidate) => candidate.name === name);
  if (!field) throw new Error(`field ${name} missing`);
  return field;
};

describe('buildFields', () => {
  const fields = buildFields(
    game(
      'demo',
      {
        title: { type: 'string', title: 'Title', description: 'Shown to players', default: 'Hi' },
        serverPassword: { type: 'string', minLength: 5 },
        token: { type: 'string', format: 'password' },
        mode: {
          anyOf: [
            { const: 'easy', type: 'string' },
            { const: 'HARD_MODE', type: 'string' },
          ],
          default: 'easy',
        },
        players: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
        memoryMb: { type: 'integer', minimum: 1024, maximum: 65536, default: 4096 },
        public: { type: 'boolean', default: true },
        hidden: { type: 'boolean' },
        list: { type: 'array' },
      },
      ['serverPassword', 'title']
    )
  );

  test('maps schema types to field kinds', () => {
    const kinds = Object.fromEntries(fields.map((field) => [field.name, field.kind]));
    expect(kinds).toEqual({
      title: 'text',
      serverPassword: 'password',
      token: 'password',
      mode: 'select',
      players: 'number',
      memoryMb: 'slider',
      public: 'switch',
      hidden: 'switch',
    });
  });

  test('uses title as label, falls back to the name, keeps the description', () => {
    expect(fieldOf(fields, 'title')).toMatchObject({
      label: 'Title',
      description: 'Shown to players',
    });
    expect(fieldOf(fields, 'serverPassword').label).toBe('serverPassword');
  });

  test('anyOf of const literals become choices with readable labels', () => {
    expect(fieldOf(fields, 'mode').choices).toEqual([
      { value: 'easy', label: 'Easy' },
      { value: 'HARD_MODE', label: 'HARD_MODE' },
    ]);
  });

  test('defaults are pre-filled, switches default to false', () => {
    expect(initialValues(fields)).toMatchObject({
      title: 'Hi',
      serverPassword: '',
      mode: 'easy',
      players: '5',
      memoryMb: '4096',
      public: true,
      hidden: false,
    });
  });

  test('overrides win over defaults', () => {
    expect(initialValues(fields, { title: 'Mine' }).title).toBe('Mine');
  });

  test('required means required in the schema and without default', () => {
    expect(fieldOf(fields, 'serverPassword').required).toBe(true);
    expect(fieldOf(fields, 'title').required).toBe(false);
    expect(fieldOf(fields, 'players').required).toBe(false);
  });

  test('memory slider gets a coarse step, bounds and unsupported types are skipped', () => {
    expect(fieldOf(fields, 'memoryMb')).toMatchObject({ step: 256, minimum: 1024, maximum: 65536 });
    expect(fields.some((field) => field.name === 'list')).toBe(false);
  });
});

describe('validateFields', () => {
  const fields = buildFields(
    game(
      'demo',
      {
        worldName: { type: 'string', pattern: '^[A-Za-z]{1,5}$', default: 'World' },
        serverPassword: { type: 'string', minLength: 5, maxLength: 8 },
        players: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
        ratio: { type: 'number' },
      },
      ['serverPassword']
    )
  );
  const valid = initialValues(fields, { serverPassword: 'secret' });

  test('defaults plus a password are valid', () => {
    expect(validateFields(fields, valid)).toEqual({});
  });

  test('required field without default must be filled', () => {
    expect(validateFields(fields, { ...valid, serverPassword: ' ' })).toEqual({
      serverPassword: 'Required',
    });
  });

  test('checks minLength, maxLength and pattern', () => {
    expect(validateFields(fields, { ...valid, serverPassword: 'abcd' }).serverPassword).toContain(
      'at least 5'
    );
    expect(
      validateFields(fields, { ...valid, serverPassword: 'abcdefghi' }).serverPassword
    ).toContain('at most 8');
    expect(validateFields(fields, { ...valid, worldName: 'Too long name' }).worldName).toBe(
      'Invalid format'
    );
  });

  test('checks number bounds and integers', () => {
    expect(validateFields(fields, { ...valid, players: '0' }).players).toBe('Must be at least 1');
    expect(validateFields(fields, { ...valid, players: '11' }).players).toBe('Must be at most 10');
    expect(validateFields(fields, { ...valid, players: '2.5' }).players).toBe(
      'Enter a whole number'
    );
    expect(validateFields(fields, { ...valid, players: 'abc' }).players).toBe('Enter a number');
    expect(validateFields(fields, { ...valid, ratio: '2.5' }).ratio).toBeUndefined();
  });

  test('empty optional fields are valid', () => {
    expect(validateFields(fields, { ...valid, players: '', ratio: '' })).toEqual({});
  });
});

describe('showWhen (minecraft-java cfSlug)', () => {
  const fields = buildFields({
    id: 'minecraft-java',
    options: {
      type: 'object',
      properties: {
        type: { anyOf: [{ const: 'VANILLA' }, { const: 'AUTO_CURSEFORGE' }], default: 'VANILLA' },
        cfSlug: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' },
      },
    },
  });
  const cfSlug = fieldOf(fields, 'cfSlug');

  test('is hidden until the type matches, then required', () => {
    const vanilla = initialValues(fields);
    expect(isVisible(cfSlug, vanilla)).toBe(false);
    expect(validateFields(fields, vanilla)).toEqual({});
    expect(toOptions(fields, { ...vanilla, cfSlug: 'stale' })).toEqual({ type: 'VANILLA' });

    const modpack = { ...vanilla, type: 'AUTO_CURSEFORGE' };
    expect(isVisible(cfSlug, modpack)).toBe(true);
    expect(validateFields(fields, modpack)).toEqual({ cfSlug: 'Required' });
    expect(validateFields(fields, { ...modpack, cfSlug: 'Bad Slug' }).cfSlug).toBe(
      'Invalid format'
    );
  });
});

describe('toOptions', () => {
  const fields = buildFields(
    game('demo', {
      name: { type: 'string' },
      players: { type: 'integer', default: 5 },
      mode: { anyOf: [{ const: 1 }, { const: 2 }], default: 2 },
      public: { type: 'boolean' },
    })
  );

  test('converts numbers and select values, drops empty optional text', () => {
    expect(toOptions(fields, initialValues(fields, { players: '7' }))).toEqual({
      players: 7,
      mode: 2,
      public: false,
    });
  });
});

describe('parseServerError', () => {
  test('assigns `field: reason` to known fields, the rest is general', () => {
    expect(
      parseServerError("serverPassword: too short; subdomain: 'x' is taken; boom", [
        'serverPassword',
        'subdomain',
      ])
    ).toEqual({
      fields: { serverPassword: 'too short', subdomain: "'x' is taken" },
      general: ['boom'],
    });
  });

  test('unknown field names stay visible as general message', () => {
    expect(parseServerError('options: invalid', ['name']).general).toEqual(['options: invalid']);
  });
});

describe('requiresEula', () => {
  test.each([
    ['minecraft-java', true],
    ['minecraft-bedrock', true],
    ['valheim', false],
  ])('%s -> %p', (id, expected) => {
    expect(requiresEula(id)).toBe(expected);
  });
});

describe('real game registry', () => {
  // Schutz für „neues Spiel ohne Web-Code“: jede Option jedes Spiels wird zu einem Feld.
  test.each(GAMES.map((definition) => [definition.id, definition] as const))(
    '%s: every option becomes a field and defaults validate',
    (_id, definition) => {
      const schema = JSON.parse(JSON.stringify(definition.options));
      const fields = buildFields({ id: definition.id, options: schema });
      expect(fields.map((field) => field.name)).toEqual(Object.keys(schema.properties));

      const passwords = Object.fromEntries(
        fields
          .filter((field) => field.kind === 'password')
          .map((field) => [field.name, 'secret-pw'])
      );
      expect(validateFields(fields, initialValues(fields, passwords))).toEqual({});
    }
  );
});

describe('requiredMemoryMb', () => {
  const memoryField = (defaultValue: string): FieldSpec => ({
    name: 'memoryMb',
    kind: 'slider',
    label: 'Memory',
    secret: false,
    required: false,
    defaultValue,
  });

  test('nimmt die Speicher-Option des Formulars', () => {
    expect(
      requiredMemoryMb({ defaultMemoryMb: 5120 }, [memoryField('4096')], { memoryMb: '2048' })
    ).toBe(2048);
  });

  test('fällt ohne Speicher-Option auf den Standard des Spiels zurück', () => {
    expect(requiredMemoryMb({ defaultMemoryMb: 1536 }, [], {})).toBe(1536);
  });

  test('ungültige Eingabe: Standard des Spiels', () => {
    expect(
      requiredMemoryMb({ defaultMemoryMb: 5120 }, [memoryField('4096')], { memoryMb: '' })
    ).toBe(5120);
  });

  test('nichts bekannt: undefined', () => {
    expect(requiredMemoryMb({}, [], {})).toBeUndefined();
  });
});

describe('Server ändern', () => {
  const terraria = GAMES.find((candidate) => candidate.id === 'terraria')!;
  const valheim = GAMES.find((candidate) => candidate.id === 'valheim')!;
  const gameInfo = (definition: (typeof GAMES)[number]) =>
    ({ id: definition.id, options: JSON.parse(JSON.stringify(definition.options)) }) as GameInfo;

  test('erkennt Geheimnisse am Schema', () => {
    const fields = buildFields(gameInfo(terraria));
    expect(fieldOf(fields, 'password')).toMatchObject({ secret: true, kind: 'password' });
    expect(fieldOf(fields, 'maxPlayers').secret).toBe(false);
  });

  test('forEditing: ein Geheimnis ist nie Pflicht und nennt „behalten“ in der Beschreibung', () => {
    const fields = buildFields(gameInfo(valheim));
    expect(fieldOf(fields, 'serverPassword').required).toBe(true);

    const editable = forEditing(fields);
    const password = fieldOf(editable, 'serverPassword');
    expect(password.required).toBe(false);
    expect(password.description).toContain('Leave empty to keep the current value.');
    expect(validateFields(editable, initialValues(editable, { worldName: 'Dedicated' }))).toEqual(
      {}
    );
  });

  test('forEditing lässt andere Felder unverändert', () => {
    const fields = buildFields(gameInfo(terraria));
    expect(fieldOf(forEditing(fields), 'maxPlayers')).toEqual(fieldOf(fields, 'maxPlayers'));
  });

  test('optionsToValues: gespeicherte Optionen als Formularwerte, Geheimnisse leer', () => {
    const fields = forEditing(buildFields(gameInfo(terraria)));
    const values = optionsToValues(fields, {
      worldName: 'Itest',
      worldSize: 'small',
      difficulty: 'expert',
      maxPlayers: 4,
    });
    expect(values).toMatchObject({
      worldName: 'Itest',
      worldSize: 'small',
      difficulty: 'expert',
      maxPlayers: '4',
      password: '',
    });
    expect(toOptions(fields, values)).toEqual({
      worldName: 'Itest',
      worldSize: 'small',
      difficulty: 'expert',
      maxPlayers: 4,
    });
  });

  test('optionsToValues: Schalter bleiben boolean, fehlende Optionen bekommen den Standard', () => {
    const fields = buildFields(
      game('demo', {
        public: { type: 'boolean', default: true },
        players: { type: 'integer', default: 5 },
      })
    );
    expect(optionsToValues(fields, { public: false })).toEqual({ public: false, players: '5' });
  });
});
