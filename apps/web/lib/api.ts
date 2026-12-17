'use server';

import { treaty } from '@elysiajs/eden';
import type { app } from 'api/src/index';
import { requireSession } from '@/lib/auth';
import { getApiHeaders, getApiUrl } from '@/lib/config';
import type { SetupStatus, SetupUpdateRequest } from '@/types/setup';
import type { TunnelSaveRequest, TunnelStatus } from '@/types/tunnel';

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
// `status` ist der HTTP-Status des Fehlers (z. B. 409 = Server läuft nicht), null ohne Antwort.
async function call<D>(request: () => Promise<{ data: D; error: ApiFailure | null }>) {
  await requireSession();
  try {
    const { data, error } = await request();
    const status = typeof error?.status === 'number' ? error.status : null;
    return { data, error: error ? describeFailure(error) : null, status };
  } catch (cause) {
    console.error('API request failed:', cause);
    return { data: null, error: 'API not reachable', status: null };
  }
}

export const listContainers = async () => call(() => api.container.list.get());

export const getContainer = async (id: string) => call(() => api.container({ id }).get());

export const listGames = async () => call(() => api.games.get());

export const createServer = async (requestBody: CreateServerRequest) =>
  call(() => api.servers.post(requestBody));

export const runServerCommand = async (id: string, cmd: string) =>
  call(() => api.container({ id }).command.post({ cmd }));

export const getJob = async (id: string) => call(() => api.servers.jobs({ id }).get());

export const listJobs = async () => call(() => api.servers.jobs.get());

export const getSystemInfo = async () => call(() => api.system.get());

export const getContainerStats = async (id: string) =>
  call(() => api.container({ id }).stats.get());

/** Statistik aller laufenden Server in einem Aufruf, nach Container-id. */
export const listContainerStats = async () => call(() => api.container.stats.get());

export const getPlayers = async (id: string) => call(() => api.container({ id }).players.get());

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

export const getContainerOptions = async (id: string) =>
  call(() => api.container({ id }).options.get());

export type UpdateOptionsRequest = Parameters<
  ReturnType<typeof api.container>['options']['put']
>[0];

export const updateContainerOptions = async (id: string, requestBody: UpdateOptionsRequest) =>
  call(() => api.container({ id }).options.put(requestBody));

export const listBackups = async (id: string) => call(() => api.container({ id }).backups.get());

export const createBackup = async (id: string) => call(() => api.container({ id }).backups.post());

export const deleteBackup = async (id: string, backupId: string) =>
  call(() => api.container({ id }).backups({ backupId }).delete());

export const restoreBackup = async (id: string, backupId: string) =>
  call(() => api.container({ id }).restore.post({ backupId }));

export const getAutomation = async (id: string) =>
  call(() => api.container({ id }).automation.get());

export type UpdateAutomationRequest = Parameters<
  ReturnType<typeof api.container>['automation']['put']
>[0];

export const updateAutomation = async (id: string, requestBody: UpdateAutomationRequest) =>
  call(() => api.container({ id }).automation.put(requestBody));

/** Zurück zu den Standardwerten (löscht die Einstellungen des Servers). */
export const resetAutomation = async (id: string) =>
  call(() => api.container({ id }).automation.delete());

// Die Tunnel- und Setup-Routen laufen über fetch statt treaty, damit die Web-App auch gegen eine API
// baut, die sie noch nicht kennt (die Antwort ist jeweils typisiert).
async function jsonRequest<T>(
  path: string,
  method: 'GET' | 'PUT' | 'DELETE',
  body?: object
): Promise<{ data: T | null; error: ApiFailure | null }> {
  const response = await fetch(`${getApiUrl()}${path}`, {
    method,
    headers: { ...getApiHeaders(), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    cache: 'no-store',
  });
  if (response.ok) return { data: await response.json(), error: null };
  const text = await response.text();
  let value: unknown = text;
  try {
    value = JSON.parse(text);
  } catch {
    // Klartext (z. B. "invalid connection code") bleibt, wie er ist
  }
  return { data: null, error: { status: response.status, value } };
}

export const getTunnel = async () => call(() => jsonRequest<TunnelStatus>('/tunnel', 'GET'));

export const saveTunnel = async (requestBody: TunnelSaveRequest) =>
  call(() => jsonRequest<TunnelStatus>('/tunnel', 'PUT', requestBody));

export const disableTunnel = async () => call(() => jsonRequest<TunnelStatus>('/tunnel', 'DELETE'));

export const getSetup = async () => call(() => jsonRequest<SetupStatus>('/setup', 'GET'));

export const updateSetup = async (requestBody: SetupUpdateRequest) =>
  call(() => jsonRequest<SetupStatus>('/setup', 'PUT', requestBody));
