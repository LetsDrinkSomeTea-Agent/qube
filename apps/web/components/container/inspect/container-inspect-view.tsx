'use client';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { BackupPolicy } from '@/lib/backups';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';
import { ConnectionAddress } from '@/components/container/connection-address';
import type { ContainerInfo } from '@/types/container';
import { BackupsCard } from './backups-card';
import { ContainerActionsBar } from './container-actions-bar';
import { PlayersCard } from './players-card';
import { ResourcesCard } from './resources-card';
import { ServerConsole } from './server-console';
import { IconBox, IconClock, IconNetwork, IconServer, IconActivity } from '@tabler/icons-react';

/** Beispielbefehl nur für Minecraft Java; andere Spiele bekommen den neutralen Platzhalter. */
const COMMAND_EXAMPLES: Record<string, string> = { 'minecraft-java': 'e.g. list' };

interface ContainerInspectViewProps {
  container: ContainerInfo;
  /** Für Download-Link und Log-Stream: ein <a>/EventSource bekommt den basePath nicht automatisch. */
  basePath: string;
  /** Zeitplan der automatischen Backups (GET /system); undefined, wenn unbekannt. */
  backupPolicy?: BackupPolicy;
}

function InfoCard({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <span className="text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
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
      {/* Header Section */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-3xl font-bold tracking-tight">{container.name}</h2>
            <p className="text-muted-foreground flex items-center gap-2 mt-1">
              <IconBox className="w-4 h-4" />
              {container.containerName}
              <span className="text-xs bg-muted px-2 py-0.5 rounded-full font-mono text-muted-foreground">
                {container.id.substring(0, 12)}
              </span>
            </p>
          </div>
          <Badge
            variant={isRunning ? 'default' : 'secondary'}
            className={isRunning ? 'bg-green-600 hover:bg-green-700' : ''}
          >
            <IconActivity className="w-3 h-3 mr-1" />
            {container.status}
          </Badge>
        </div>
        <ContainerActionsBar container={container} isRunning={isRunning} basePath={basePath} />
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList
          className={cn(
            'grid w-full',
            hasData ? 'grid-cols-5 lg:w-[600px]' : 'grid-cols-4 lg:w-[480px]'
          )}
        >
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="console">Console</TabsTrigger>
          {hasData && <TabsTrigger value="backups">Backups</TabsTrigger>}
          <TabsTrigger value="environment">Environment</TabsTrigger>
          <TabsTrigger value="network">Network</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-4 mt-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <InfoCard title="Image" icon={<IconServer />}>
              <div className="text-sm font-bold truncate" title={container.image}>
                {container.image}
              </div>
            </InfoCard>
            <InfoCard title="Address" icon={<IconNetwork />}>
              <ConnectionAddress address={container.address} className="text-sm" />
            </InfoCard>
            <InfoCard title="Created" icon={<IconClock />}>
              <div className="text-sm font-mono text-muted-foreground">
                {formatDateTime(container.createdAt)}
              </div>
            </InfoCard>
            <InfoCard title="Started" icon={<IconClock />}>
              <div className="text-sm font-mono text-muted-foreground">
                {formatDateTime(container.startedAt)}
              </div>
            </InfoCard>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <ResourcesCard containerId={container.id} isRunning={isRunning} />
            {container.hasPlayers && (
              <PlayersCard containerId={container.id} isRunning={isRunning} />
            )}
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Labels</CardTitle>
              <CardDescription>Docker labels attached to this container.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {Object.entries(container.labels).map(
                  ([key, value]) =>
                    value && (
                      <div
                        key={key}
                        className="flex flex-col space-y-1 p-2 border rounded-md bg-muted/30"
                      >
                        <span className="text-xs font-semibold text-muted-foreground">{key}</span>
                        <span className="text-sm font-mono break-all">{value}</span>
                      </div>
                    )
                )}
                {Object.keys(container.labels).length === 0 && (
                  <div className="text-muted-foreground text-sm">No labels found.</div>
                )}
              </div>
            </CardContent>
          </Card>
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
          <Card>
            <CardHeader>
              <CardTitle>Environment Variables</CardTitle>
              <CardDescription>Configuration injected into the container.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {Object.entries(container.environment).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-2 border-b last:border-0 hover:bg-muted/50 transition-colors"
                  >
                    <span className="font-mono text-sm font-semibold text-primary">{key}</span>
                    <code
                      className="text-xs bg-muted px-2 py-1 rounded text-muted-foreground max-w-full sm:max-w-[60%] truncate"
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
            <Card>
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

            <Card>
              <CardHeader>
                <CardTitle>Attached Networks</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc list-inside space-y-1">
                  {container.attachedNetworks.map((net) => (
                    <li key={net} className="text-sm font-mono">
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
