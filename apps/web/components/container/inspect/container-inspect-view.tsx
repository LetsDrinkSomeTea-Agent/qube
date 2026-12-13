'use client';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { BackupPolicy } from '@/lib/backups';
import { cn } from '@/lib/utils';
import { ConnectionAddress } from '@/components/container/connection-address';
import { StatusBadge } from '@/components/container/status-badge';
import { GameIcon } from '@/components/games/game-icons';
import type { ContainerInfo } from '@/types/container';
import { AutomationSummaryCard } from '@/components/container/automation/automation-summary-card';
import { BackupsCard } from './backups-card';
import { ContainerActionsBar } from './container-actions-bar';
import { DetailsSection } from './details-section';
import { PlayersCard } from './players-card';
import { ResourcesCard } from './resources-card';
import { ServerConsole } from './server-console';

/** Beispielbefehl nur für Minecraft Java; andere Spiele bekommen den neutralen Platzhalter. */
const COMMAND_EXAMPLES: Record<string, string> = { 'minecraft-java': 'e.g. list' };

interface ContainerInspectViewProps {
  container: ContainerInfo;
  /** Für Download-Link und Log-Stream: ein <a>/EventSource bekommt den basePath nicht automatisch. */
  basePath: string;
  /** Zeitplan der automatischen Backups (GET /system); undefined, wenn unbekannt. */
  backupPolicy?: BackupPolicy;
}

export function ContainerInspectView({
  container,
  basePath,
  backupPolicy,
}: ContainerInspectViewProps) {
  const isRunning = container.status.toLowerCase() === 'running';
  const hasData = Boolean(container.labels['qube.server.datapath']);

  return (
    <div className="flex flex-col gap-6 w-full">
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <GameIcon gameId={container.game} className="mt-1 size-9 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight wrap-break-word md:text-3xl">
              {container.name}
            </h1>
            <p className="text-sm text-muted-foreground">{container.gameName}</p>
          </div>
          <StatusBadge status={container.status} />
        </div>
        {container.address && <ConnectionAddress address={container.address} className="text-sm" />}
        <ContainerActionsBar container={container} isRunning={isRunning} basePath={basePath} />
      </header>

      <Tabs defaultValue="overview" className="w-full">
        {/* Auf dem Handy scrollt die Leiste waagerecht (ohne Balken), ab md füllt sie die Breite. */}
        <div className="-mx-4 overflow-x-auto px-4 scrollbar-hide md:mx-0 md:overflow-visible md:px-0">
          <TabsList
            className={cn(
              'w-max min-w-full max-md:group-data-horizontal/tabs:h-11 md:grid md:w-full',
              hasData ? 'md:grid-cols-5 lg:w-[600px]' : 'md:grid-cols-4 lg:w-[480px]'
            )}
          >
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="console">Console</TabsTrigger>
            {hasData && <TabsTrigger value="backups">Backups</TabsTrigger>}
            <TabsTrigger value="environment">Environment</TabsTrigger>
            <TabsTrigger value="network">Network</TabsTrigger>
          </TabsList>
        </div>

        {/* Overview Tab */}
        <TabsContent value="overview" className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <ResourcesCard containerId={container.id} isRunning={isRunning} />
            {container.hasPlayers && (
              <PlayersCard containerId={container.id} isRunning={isRunning} />
            )}
          </div>
          {/* Nichts zu automatisieren: ohne Daten keine Backups, ohne Spielerliste kein Auto-Stop */}
          {(hasData || container.hasPlayers) && (
            <AutomationSummaryCard
              containerId={container.id}
              isRunning={isRunning}
              hasData={hasData}
            />
          )}
          <DetailsSection container={container} />
        </TabsContent>

        {/* Console Tab: der Inhalt wird erst beim Öffnen des Tabs eingehängt, der Stream startet dann */}
        <TabsContent value="console" className="mt-4">
          <ServerConsole
            key={`${container.id}-${isRunning}`}
            containerId={container.id}
            isRunning={isRunning}
            hasConsole={container.hasConsole}
            basePath={basePath}
            placeholder={COMMAND_EXAMPLES[container.game]}
          />
        </TabsContent>

        {/* Backups Tab: wie die Konsole erst beim Öffnen eingehängt (lädt dann die Liste) */}
        {hasData && (
          <TabsContent value="backups" className="mt-4">
            <BackupsCard
              containerId={container.id}
              isRunning={isRunning}
              policy={backupPolicy}
              basePath={basePath}
            />
          </TabsContent>
        )}

        {/* Environment Tab */}
        <TabsContent value="environment" className="mt-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Environment Variables</CardTitle>
              <CardDescription>Configuration injected into the container.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {Object.entries(container.environment).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex flex-col gap-1 sm:flex-row sm:items-center justify-between p-2 border-b last:border-0 hover:bg-muted/50 transition-colors"
                  >
                    <span className="font-mono text-sm font-semibold text-primary break-all">
                      {key}
                    </span>
                    <code
                      className="text-xs bg-muted px-2 py-1 rounded text-muted-foreground max-w-full break-all sm:max-w-[60%] sm:truncate"
                      title={value}
                    >
                      {value}
                    </code>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Network Tab */}
        <TabsContent value="network" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card size="sm">
              <CardHeader>
                <CardTitle>Open Ports</CardTitle>
              </CardHeader>
              <CardContent>
                {container.ports.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {container.ports.map((port) => (
                      <Badge key={port} variant="outline" className="font-mono text-sm px-3 py-1">
                        {port}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No ports exposed.</p>
                )}
              </CardContent>
            </Card>

            <Card size="sm">
              <CardHeader>
                <CardTitle>Attached Networks</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc list-inside space-y-1">
                  {container.attachedNetworks.map((net) => (
                    <li key={net} className="text-sm font-mono break-all">
                      {net}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
