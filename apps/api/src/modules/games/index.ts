import { Elysia, t } from 'elysia';
import { GAMES } from '../../games';
import { getDefaultOptions } from '../../games/options';
import type { AnyGame } from '../../games/types';
import { GamesModel } from './model';

function toGameInfo(game: AnyGame): GamesModel.gameInfo {
  return {
    id: game.id,
    name: game.name,
    description: game.description,
    category: game.category,
    // Round trip through JSON drops TypeBox's internal symbol keys.
    options: JSON.parse(JSON.stringify(game.options)),
    ports: game.ports,
    http: Boolean(game.http),
    hasConsole: Boolean(game.console),
    hasPlayers: Boolean(game.players),
    defaultMemoryMb: game.memory?.(getDefaultOptions(game.options)).limitMb,
  };
}

export const games = new Elysia({ prefix: '/games' }).get('/', () => GAMES.map(toGameInfo), {
  response: { 200: t.Array(GamesModel.gameInfo) },
  tags: ['Games'],
});
