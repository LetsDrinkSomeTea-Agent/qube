export const dynamic = 'force-dynamic';

import { AutoRefresh } from '@/components/core/auto-refresh';
import { DeployingJobs } from '@/components/deploy/deploying-jobs';
import { ServerCard } from '@/components/container/server-card';
import { SetupCard } from '@/components/dashboard/setup-card';
import { SystemCard } from '@/components/dashboard/system-card';
import { TunnelTile } from '@/components/dashboard/tunnel-tile';
import Navbar from '@/components/navigation/navbar';
import { Button } from '@/components/ui/button';
import {
  getPlayers,
  getSetup,
  getSystemInfo,
  getTunnel,
  listContainers,
  listContainerStats,
  listJobs,
} from '@/lib/api';
import { visibleJobs } from '@/lib/deploy-progress';
import { isOnboardingOpen } from '@/lib/setup';
import { toPlayerStatus, type PlayerStatus } from '@/lib/players';
import type { ContainerInfo } from '@/types/container';
import { IconPlus } from '@tabler/icons-react';
import Link from 'next/link';

const REFRESH_INTERVAL_MS = 10_000;

/** Spielerlisten der laufenden Server; ein Fehler betrifft nur den jeweiligen Server. */
async function loadPlayers(containers: ContainerInfo[]): Promise<Map<string, PlayerStatus>> {
  const candidates = containers.filter(
    ({ status, hasPlayers }) => status === 'running' && hasPlayers
  );
  const entries = await Promise.all(
    candidates.map(async ({ id }) => [id, toPlayerStatus(await getPlayers(id))] as const)
  );
  return new Map(entries);
}

export default async function Page() {
  // System, Auslastung, Jobs, Tunnel und Setup sind Beiwerk: fehlen sie, zeigt das Dashboard den Rest.
  const [
    { data: containers, error },
    { data: system },
    { data: stats },
    { data: jobs },
    { data: tunnel },
    { data: setup },
  ] = await Promise.all([
    listContainers(),
    getSystemInfo(),
    listContainerStats(),
    listJobs(),
    getTunnel(),
    getSetup(),
  ]);
  const players = await loadPlayers(containers ?? []);

  if (error) {
    console.error('Error loading containers:', error);
  }

  return (
    <main className="relative flex min-h-screen flex-col">
      <Navbar />
      <AutoRefresh intervalMs={REFRESH_INTERVAL_MS} />
      <div className="flex-1 container mx-auto flex flex-col gap-4 px-4 py-4 md:gap-6 md:py-8">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Dashboard</h1>
          <Button size="lg" asChild>
            <Link href="/browse">
              <IconPlus /> Deploy a server
            </Link>
          </Button>
        </div>

        {error && (
          <div className="bg-destructive/15 text-destructive p-4 rounded-md">
            Error loading servers: <pre>{error}</pre>
          </div>
        )}

        {setup && isOnboardingOpen(setup) && <SetupCard setup={setup} />}
        <DeployingJobs jobs={visibleJobs(jobs ?? [])} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <TunnelTile tunnel={tunnel} />
          <Link
            href="/setup"
            className="text-sm text-muted-foreground hover:text-foreground max-md:py-2"
          >
            Setup guide
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-3">
          <SystemCard system={system} className="max-lg:order-last" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 lg:col-span-2">
            {containers?.map((container) => (
              <ServerCard
                key={container.id}
                container={container}
                stats={stats?.[container.id]}
                players={players.get(container.id)}
              />
            ))}
            {containers?.length === 0 && (
              <p className="text-muted-foreground md:col-span-2">
                No servers yet. Deploy your first one to get started.
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
