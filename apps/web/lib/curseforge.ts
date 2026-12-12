'use server';

import { Featured, Modpack } from '@/types/modpack';
import { Curseforge } from 'node-curseforge';
import { requireSession } from '@/lib/auth';

const baseUrl = 'https://api.curseforge.com';

type ModpackDefinition = {
  name: string;
  id: number;
};

const supportedModpacks: ModpackDefinition[] = [
  {
    name: 'All The Mods 9',
    id: 715572,
  },
  {
    name: 'BetterMC - BMC4 Forge',
    id: 876781,
  },
];

class CurseforgeError extends Error {}

/** Ergebnis statt Exception: Fehler aus Server Actions erreichen den Client nur anonymisiert. */
export type CurseforgeResult<T> = { data: T; error: null } | { data: null; error: string };

const requireApiKey = () => {
  const apiKey = process.env.CF_API_KEY;
  if (!apiKey) {
    throw new CurseforgeError('CurseForge-Suche nicht verfügbar: CF_API_KEY fehlt auf dem Server');
  }
  return apiKey;
};

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}) {
  const res = await fetch(baseUrl + path, {
    method: init.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      'x-api-key': requireApiKey(),
      'Content-Type': 'application/json',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new CurseforgeError(`CurseForge antwortet mit HTTP ${res.status}`);
  return (await res.json()).data as T;
}

async function getGameId(game: string) {
  return (await new Curseforge(requireApiKey()).get_game(game)).id;
}

async function guarded<T>(task: () => Promise<T>): Promise<CurseforgeResult<T>> {
  await requireSession();
  try {
    return { data: await task(), error: null };
  } catch (cause) {
    if (cause instanceof CurseforgeError) return { data: null, error: cause.message };
    console.error('CurseForge request failed:', cause);
    return { data: null, error: 'CurseForge-Anfrage fehlgeschlagen' };
  }
}

export const getMods = async () =>
  guarded(() => Promise.all(supportedModpacks.map(({ id }) => request<Modpack>(`/v1/mods/${id}`))));

export const getFeaturedModpacks = async (game: string = 'minecraft') =>
  guarded(async () =>
    request<Featured>('/v1/mods/featured', {
      method: 'POST',
      body: { gameId: await getGameId(game), excludedModIds: [] },
    })
  );

export const searchModpacks = async (query: string, game: string = 'minecraft') =>
  guarded(async () => {
    const params = new URLSearchParams({
      gameId: (await getGameId(game)).toString(),
      searchFilter: query,
      sortOrder: 'desc',
      sortField: '2',
    });
    return request<Modpack[]>(`/v1/mods/search?${params}`);
  });

export const getModpackBySlug = async (slug: string, game: string = 'minecraft') =>
  guarded(async () => {
    const params = new URLSearchParams({
      gameId: (await getGameId(game)).toString(),
      slug,
    });
    const [modpack] = await request<Modpack[]>(`/v1/mods/search?${params}`);
    if (!modpack) throw new CurseforgeError(`Modpack "${slug}" nicht gefunden`);
    return modpack;
  });

export const getModpack = async (modId: number) =>
  guarded(() => request<Modpack>(`/v1/mods/${modId}`));
