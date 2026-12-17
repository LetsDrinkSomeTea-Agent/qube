import { t } from 'elysia';

export namespace ContainerModel {
  export const qubeLabels = t.Partial(
    t.Record(
      t.Union([
        t.Literal('qube.server'),
        t.Literal('qube.server.game'),
        t.Literal('qube.server.name'),
        t.Literal('qube.server.domain'),
        t.Literal('qube.server.slug'),
        t.Literal('qube.server.volume'),
        t.Literal('qube.server.datapath'),
        t.Literal('qube.server.datadir'),
        t.Literal('qube.server.options'),
        t.Literal('qube.server.secrets'),
        t.Literal('qube.server.ports'),
        t.Literal('qube.server.srv'),
        t.Literal('qube.port.test'),
      ]),
      t.String()
    )
  );
  export type qubeLabels = typeof qubeLabels.static;

  /** Labels that are internal bookkeeping and not shown in the container info. */
  export const hiddenLabels = [
    'qube.server.options',
    'qube.server.secrets',
    'qube.server.ports',
    'qube.server.srv',
  ];

  export const secretEnvVars = ['CF_API_KEY', 'UID', 'GID', 'EULA'];
  export const secretEnvSuffixes = ['_KEY', '_TOKEN', '_SECRET', '_PASSWORD', '_PASS'];

  export const portMapping = t.Object({
    name: t.String(),
    host: t.Number(),
    container: t.Number(),
    protocol: t.Union([t.Literal('tcp'), t.Literal('udp')]),
  });

  export const containerInfo = t.Object({
    name: t.String(),
    containerName: t.String(),
    id: t.String(),
    image: t.String(),
    game: t.String(),
    gameName: t.String(),
    slug: t.Nullable(t.String()),
    ports: t.Array(t.String()),
    portMappings: t.Array(portMapping),
    domain: t.Nullable(t.String()),
    address: t.Nullable(t.String()),
    memoryLimitMb: t.Nullable(t.Number()),
    hasConsole: t.Boolean(),
    hasPlayers: t.Boolean(),
    editable: t.Boolean({
      description:
        'The options can be changed (GET/PUT /container/:id/options); false for old servers',
    }),
    attachedNetworks: t.Array(t.String()),
    labels: qubeLabels,
    environment: t.Record(t.String(), t.String()),
    createdAt: t.String(),
    startedAt: t.String(),
    status: t.String(),
  });
  export type containerInfo = typeof containerInfo.static;

  /** Everything needed to create a server container; built from a game definition. */
  export interface containerSpec {
    name: string;
    /** Identity of a server (container name and data volume); generated when omitted. */
    serverId?: string;
    image: string;
    labels: Record<string, string>;
    env: Record<string, string>;
    cmd?: string[];
    /** Docker network the container joins (server network or tunnel network). */
    network: string;
    /** Published host ports. */
    portBindings: { host: number; container: number; protocol: 'tcp' | 'udp' }[];
    /** Container ports that are only reachable inside the server network. */
    internalPorts: { container: number; protocol: 'tcp' | 'udp' }[];
    dataPath?: string;
    memoryLimitMb?: number;
    stopTimeoutS?: number;
  }

  export const response = t.String();
  export type response = typeof response.static;

  export const commandBody = t.Object({
    cmd: t.String({ minLength: 1 }),
  });
  export type commandBody = typeof commandBody.static;

  export const responseExec = t.Object({
    result: t.String(),
    exitCode: t.Optional(t.Number()),
  });
  export type responseExec = typeof responseExec.static;

  export const responseLogs = t.Object({
    logs: t.String(),
  });
  export type responseLogs = typeof responseLogs.static;

  export const stats = t.Object({
    cpuPercent: t.Number({ description: '100 = one fully used CPU core, like docker stats' }),
    memoryUsedMb: t.Number({ description: 'Without reclaimable page cache, like docker stats' }),
    memoryLimitMb: t.Nullable(t.Number({ description: 'null: no memory limit' })),
  });
  export type stats = typeof stats.static;

  export const playerList = t.Object({
    online: t.Array(t.String()),
    max: t.Optional(t.Number()),
  });
  export type playerList = typeof playerList.static;

  export const logEvent = t.Object({
    stream: t.Union([t.Literal('stdout'), t.Literal('stderr')]),
    line: t.String(),
  });
  export type logEvent = typeof logEvent.static;

  export const responseId = t.Object({
    id: t.String(),
  });
  export type responseId = typeof responseId.static;
}
