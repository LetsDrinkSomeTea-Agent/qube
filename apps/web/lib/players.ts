// Spielerliste eines Servers; die API-Antwort kennt „noch nicht bereit“ als eigenen Fall (409).

import type { PlayerList } from '@/types/monitoring';

export type PlayerStatus =
  | { kind: 'online'; online: string[]; max?: number }
  | { kind: 'starting' }
  | { kind: 'unavailable' };

const HTTP_CONFLICT = 409;

export function toPlayerStatus(result: {
  data: PlayerList | null;
  status: number | null;
}): PlayerStatus {
  if (result.data) return { kind: 'online', online: result.data.online, max: result.data.max };
  return result.status === HTTP_CONFLICT ? { kind: 'starting' } : { kind: 'unavailable' };
}

/** "3/20" oder, ohne bekanntes Maximum, "3". */
export const formatPlayerCount = (online: number, max?: number) =>
  max === undefined ? String(online) : `${online}/${max}`;
