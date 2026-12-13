import { depicture } from './depicture';
import { factorio } from './factorio';
import { minecraftBedrock } from './minecraft-bedrock';
import { minecraftJava } from './minecraft-java';
import { pixelParty } from './pixel-party';
import { satisfactory } from './satisfactory';
import { scribblers } from './scribblers';
import { terraria } from './terraria';
import { tosios } from './tosios';
import type { AnyGame } from './types';
import { valheim } from './valheim';
import { yaygara } from './yaygara';

/** Every supported game. A new game is one file in this folder plus one entry here. */
export const GAMES: AnyGame[] = [
  minecraftJava,
  minecraftBedrock,
  scribblers,
  pixelParty,
  yaygara,
  depicture,
  tosios,
  valheim,
  terraria,
  factorio,
  satisfactory,
];

export function getGame(id: string): AnyGame | undefined {
  return GAMES.find((game) => game.id === id);
}
