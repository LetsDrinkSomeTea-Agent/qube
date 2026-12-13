import {
  IconBuildingFactory2,
  IconConfetti,
  IconCrosshair,
  IconCube,
  IconDeviceGamepad,
  IconDeviceGamepad2,
  IconEngine,
  IconMasksTheater,
  IconPalette,
  IconPencil,
  IconPick,
  IconSword,
  type Icon,
} from '@tabler/icons-react';
import { createElement } from 'react';

// Optional: ein Spiel ohne Eintrag bekommt das generische Icon.
const GAME_ICONS: Record<string, Icon> = {
  'minecraft-java': IconCube,
  'minecraft-bedrock': IconDeviceGamepad,
  scribblers: IconPencil,
  valheim: IconSword,
  terraria: IconPick,
  factorio: IconBuildingFactory2,
  satisfactory: IconEngine,
  'pixel-party': IconConfetti,
  yaygara: IconMasksTheater,
  depicture: IconPalette,
  tosios: IconCrosshair,
};

export const getGameIcon = (gameId: string): Icon => GAME_ICONS[gameId] ?? IconDeviceGamepad2;

export const GameIcon = ({ gameId, className }: { gameId: string; className?: string }) =>
  createElement(getGameIcon(gameId), { className });
