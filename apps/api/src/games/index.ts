import { factorio } from './factorio';
import { minecraftBedrock } from './minecraft-bedrock';
import { minecraftJava } from './minecraft-java';
import { satisfactory } from './satisfactory';
import { scribblers } from './scribblers';
import { terraria } from './terraria';
import type { AnyGame } from './types';
import { valheim } from './valheim';

/** Every supported game. A new game is one file in this folder plus one entry here. */
export const GAMES: AnyGame[] = [
  minecraftJava,
  minecraftBedrock,
  scribblers,
  valheim,
  terraria,
  factorio,
  satisfactory,
];

export function getGame(id: string): AnyGame | undefined {
  return GAMES.find((game) => game.id === id);
}
