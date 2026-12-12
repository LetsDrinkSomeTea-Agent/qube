import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const scribblers = defineGame({
  id: 'scribblers',
  name: 'Scribble-rs',
  description: 'Draw and guess in the browser, no client install needed.',
  category: 'Party',
  image: 'biosmarcel/scribble.rs',
  options: t.Object({
    language: t.Union([t.Literal('de_DE'), t.Literal('en_US'), t.Literal('es_ES')], {
      title: 'Word language',
      description: 'Language of the words that are drawn.',
      default: 'de_DE',
    }),
    rounds: t.Integer({
      title: 'Rounds',
      description: 'Number of rounds per game.',
      default: 5,
      minimum: 1,
      maximum: 20,
    }),
    public: t.Boolean({
      title: 'Public lobbies',
      description: 'List lobbies publicly on the start page.',
      default: true,
    }),
  }),
  ports: [],
  http: { port: 8080 },
  env: (options) => ({
    LANGUAGE: options.language,
    PUBLIC: String(options.public),
    ROUNDS: String(options.rounds),
  }),
});
