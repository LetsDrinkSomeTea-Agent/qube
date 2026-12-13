import { Type as t } from '@sinclair/typebox';
import { defineGame } from './types';

export const yaygara = defineGame({
  id: 'yaygara',
  name: 'Yaygara',
  description:
    'Taboo and charades style word game in teams. One shared device is passed around, so it needs no accounts or rooms.',
  category: 'Party',
  image: 'mertskaplan/yaygara',
  options: t.Object({}),
  ports: [],
  http: { port: 80 },
  memory: () => ({ limitMb: 128 }),
  env: () => ({}),
});
