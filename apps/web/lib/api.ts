'use server';

import { treaty } from '@elysiajs/eden';
import type { app } from 'api/src/index';
import { requireSession } from '@/lib/auth';
import { getApiHeaders, getApiUrl } from '@/lib/config';

// Nicht exportiert: 'use server' erlaubt nur async-Funktionen. Jede davon ruft
// call() auf und prüft damit die Session, bevor die API angesprochen wird.
const api = treaty<typeof app>(getApiUrl(), { headers: getApiHeaders() });

export type CreateServerRequest = Parameters<typeof api.servers.post>[0];

interface ApiFailure {
  status: unknown;
  value: unknown;
}

function describeFailure({ status, value }: ApiFailure): string {
  if (typeof value === 'string' && value) return value;
  if (
    value &&
    typeof value === 'object' &&
    'message' in value &&
    typeof value.message === 'string'
  ) {
    return value.message;
  }
  return `API error (HTTP ${status})`;
}

// Fehler als String zurückgeben: Eden-Fehlerobjekte lassen sich nicht an den Client serialisieren.
async function call<D>(request: () => Promise<{ data: D; error: ApiFailure | null }>) {
  await requireSession();
  try {
    const { data, error } = await request();
    return { data, error: error ? describeFailure(error) : null };
  } catch (cause) {
    console.error('API request failed:', cause);
    return { data: null, error: 'API not reachable' };
  }
}

export const listContainers = async () => call(() => api.container.list.get());

export const getContainer = async (id: string) => call(() => api.container({ id }).get());

export const listGames = async () => call(() => api.games.get());

export const createServer = async (requestBody: CreateServerRequest) =>
  call(() => api.servers.post(requestBody));

export const runServerCommand = async (id: string, cmd: string) =>
  call(() => api.container({ id }).command.post({ cmd }));

export const getContainerLogs = async (id: string) =>
  call(() => api.container({ id }).logs.get({ query: { type: 'stdout', tail: 100 } }));

export const startContainer = async (id: string) => call(() => api.container({ id }).start.put());

export const stopContainer = async (id: string, force: boolean = false) =>
  call(() => api.container({ id }).stop.put(undefined, { query: { force } }));

export const restartContainer = async (id: string) =>
  call(() => api.container({ id }).restart.put());

interface DeleteOptions {
  force?: boolean;
  removeData?: boolean;
}

export const deleteContainer = async (id: string, options: DeleteOptions = {}) => {
  const { force = false, removeData = false } = options;
  // Variable statt Literal: die API-Typen müssen removeData kennen, damit es typisiert passt
  const query = { force, removeData };
  return call(() => api.container({ id }).delete(undefined, { query }));
};
