import Docker from 'dockerode';
import type { ContainerCreateOptions, MountConfig } from 'dockerode';

import { ContainerModel } from './model';
import { randomId } from 'elysia/utils';
import { status } from 'elysia';
import tar from 'tar-stream';
import { Readable } from 'node:stream';
import { getGame } from '../../games';
import { containerPortOf, planPortSpecs, protocolsOf } from '../../games/ports';
import { buildAddress, getConnectionHost, serverDomainOf, SRV_LABEL } from '../../utils/connection';
import { DnsService, readDnsProvider } from '../../utils/dns';
import { networkForServer, readTunnelConfig, type TunnelConfig } from '../../utils/tunnel';
import type { PortMapping } from '../../utils/connection';
import { createLogLineDecoder, demuxDockerStream } from '../../utils/docker-stream';
import type { LogLine } from '../../utils/docker-stream';
import { applyPullEvent, sumPullProgress } from '../../utils/pull-progress';
import type { PullEvent, PullLayers, PullProgress } from '../../utils/pull-progress';
import { computeContainerStats } from '../../utils/stats';
import type { DockerStatsSample } from '../../utils/stats';
import { parseEnvironment } from '../../utils/environment';
import { buildBackupFileName } from '../../utils/backup';
import { readBackupConfig } from '../backups/config';
import { serverKeyOf } from '../backups/names';
import { removeServerBackups } from '../backups/store';
import { readAssignedPorts } from '../servers/spec';
import { deleteAutomation } from '../automation/store';

const DATA_VOLUME_PREFIX = 'qube-data-';
/** Tiny image for jobs on a server's volume while the server itself is stopped. */
const HELPER_IMAGE = 'busybox';
const BYTES_PER_MB = 1024 * 1024;

/** HTTP status for a failed Docker call on a container that exists: Docker's own 4xx (e.g. 409 "is running"), else 500. */
function dockerErrorStatus(err: unknown): 400 | 404 | 409 | 500 {
  const code = (err as { statusCode?: number } | null)?.statusCode;
  return code === 400 || code === 404 || code === 409 ? code : 500;
}

/** A followed container log, see ContainerService.openLogFeed. */
export interface LogFeed {
  /** Starts the delivery; returns the function that stops it and closes the connection to Docker. */
  subscribe(handlers: { onLine(line: LogLine): void; onEnd(): void }): () => void;
}

function describeDnsError(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

export const docker = new Docker({ socketPath: '/var/run/docker.sock' });

export class NetworkService {
  static getNetworkName() {
    return process.env.NETWORK_NAME || 'qube-server-network';
  }
  static async getNetworks() {
    const networks = await docker.listNetworks({
      filters: {
        label: ['qube.network=servers'],
      },
    });
    return networks.map((n) => n.Id);
  }

  static async createNetwork() {
    const network = await docker.createNetwork({
      Name: this.getNetworkName(),
      Labels: {
        'qube.network': 'servers',
      },
    });
    return network.id;
  }

  static async ensureNetwork() {
    const networks = await this.getNetworks();
    if (networks.length == 0) {
      networks.push(await this.createNetwork());
    }
    return networks;
  }

  /**
   * The network of tunnelled servers, created with the subnet the tunnel service routes. An
   * existing network with another subnet is an error: its servers would bypass the tunnel.
   */
  static async ensureTunnelNetwork(tunnel: TunnelConfig) {
    const existing = await docker.listNetworks({ filters: { name: [tunnel.network] } });
    const network = existing.find((n) => n.Name === tunnel.network);
    if (network) {
      const subnets = (network.IPAM?.Config ?? []).map((c) => c.Subnet);
      if (!subnets.includes(tunnel.subnet)) {
        throw new Error(
          `Docker network '${tunnel.network}' has subnet ${subnets.join(', ') || 'none'}, expected ${tunnel.subnet} (QUBE_TUNNEL_SUBNET); remove it or fix the setting`
        );
      }
      return network.Id;
    }
    const created = await docker.createNetwork({
      Name: tunnel.network,
      IPAM: { Driver: 'default', Config: [{ Subnet: tunnel.subnet }] },
      Labels: { 'qube.network': 'tunnel' },
    });
    return created.id;
  }

  /** Makes sure the network of a new container exists. */
  static async ensureNetworkFor(name: string) {
    const tunnel = readTunnelConfig();
    if (tunnel && name === tunnel.network) await this.ensureTunnelNetwork(tunnel);
    else await this.ensureNetwork();
  }

  /** The network a new server of this kind joins, see networkForServer. */
  static networkForServer(viaTraefik: boolean) {
    return networkForServer({
      viaTraefik,
      serverNetwork: this.getNetworkName(),
      tunnel: readTunnelConfig(),
    });
  }

  static async connectContainerToNetworks(containerId: string) {
    const networks = await this.ensureNetwork();
    for (const n in networks) {
      const network = docker.getNetwork(networks[n]!);
      await network.connect({
        Container: containerId,
      });
    }
  }
}

export class ContainerService {
  static async verifyDockerConnection() {
    try {
      const data = await docker.ping();
      console.log('Docker daemon is reachable.', data);
    } catch (err) {
      console.error('Docker daemon is not reachable:', err);
      throw status(
        500,
        `Docker daemon is not reachable {${err}}` satisfies ContainerModel.response
      );
    }
  }

  static async hasImage(imageName: string): Promise<boolean> {
    try {
      await docker.getImage(imageName).inspect();
      return true;
    } catch {
      return false;
    }
  }

  /** Pulls the image unless it exists locally; `onProgress` gets the download state of all layers. */
  static async pullImage(imageName: string, onProgress?: (progress: PullProgress) => void) {
    console.log(`Try to find image: ${imageName}`);
    if (await this.hasImage(imageName)) return;
    console.log(`Image not found locally. Pulling image: ${imageName}`);

    try {
      const stream = await docker.pull(imageName);
      let layers: PullLayers = new Map();
      await new Promise<void>((resolve, reject) =>
        docker.modem.followProgress(
          stream,
          (err) => (err ? reject(err) : resolve()),
          (event: PullEvent) => {
            const next = applyPullEvent(layers, event);
            if (next === layers) return;
            layers = next;
            const progress = sumPullProgress(layers);
            if (progress) onProgress?.(progress);
          }
        )
      );
    } catch (err) {
      console.error(`Failed to pull image: ${imageName}; ${err}`);
      throw status(
        404,
        `Failed to pull image: ${imageName}; ${err}` satisfies ContainerModel.response
      );
    }
  }

  /** Inspection of a Qube server container; 404 when it does not exist, 403 when it is not Qube's. */
  static async inspectManaged(containerId: string): Promise<Docker.ContainerInspectInfo> {
    const container = docker.getContainer(containerId);
    let cInfo: Docker.ContainerInspectInfo;
    try {
      cInfo = await container.inspect();
    } catch {
      // Preserve existing behavior: treat non-existent containers as "not managed"
      throw status(
        404,
        `Container with ID ${containerId} not found.` satisfies ContainerModel.response
      );
    }
    if (!cInfo.Config?.Labels?.['qube.server']) {
      throw status(
        403,
        `Container with ID ${containerId} is not managed by Qube.` satisfies ContainerModel.response
      );
    }
    return cInfo;
  }

  private static async ensureContainerIsManaged(
    containerId: string
  ): Promise<Record<string, string>> {
    return (await this.inspectManaged(containerId)).Config.Labels;
  }

  /** Host bindings with the spec name of their container port (ranges share one name). */
  static readPortMappings(
    bindings: Docker.ContainerInspectInfo['HostConfig']['PortBindings'],
    game: ReturnType<typeof getGame>,
    traefik: boolean,
    labels: Record<string, string>
  ): PortMapping[] {
    const specs = game ? planPortSpecs(game, traefik) : [];
    const assigned = readAssignedPorts(labels);
    const mappings: PortMapping[] = [];
    for (const [key, hosts] of Object.entries(bindings ?? {})) {
      const [portPart = '', protocol = 'tcp'] = key.split('/');
      const container = Number(portPart);
      const spec = specs.find((s) => {
        // Older servers have no label: their container ports are the declared ones.
        const first = containerPortOf(s, assigned[s.name] ?? s.container);
        return (
          protocolsOf(s).some((p) => p === protocol) &&
          container >= first &&
          container < first + (s.count ?? 1)
        );
      });
      for (const host of (hosts ?? []) as { HostPort?: string }[]) {
        if (!host.HostPort) continue;
        mappings.push({
          name: spec?.name ?? `${container}/${protocol}`,
          host: Number(host.HostPort),
          container,
          protocol: protocol === 'udp' ? 'udp' : 'tcp',
        });
      }
    }
    return mappings.sort((a, b) => a.host - b.host);
  }

  private static async getContainerInfo(id: string): Promise<ContainerModel.containerInfo> {
    const c = docker.getContainer(id);
    let cInfo = null;
    try {
      cInfo = await c.inspect();
    } catch (err) {
      console.error(`Container with ID ${id} not found.`);
      throw status(404, `Container with ID ${id} not found.` satisfies ContainerModel.response);
    }
    const image = docker.getImage(cInfo.Image);
    const imageInfo = await image.inspect();

    const labels = cInfo.Config.Labels ?? {};
    const game = getGame(labels['qube.server.game'] ?? '');
    const traefik = labels['traefik.enable'] === 'true';
    const domain = serverDomainOf(game, labels);
    const portMappings = this.readPortMappings(
      cInfo.HostConfig.PortBindings,
      game,
      traefik,
      labels
    );
    const memoryLimit = cInfo.HostConfig.Memory;

    const attachedNetworks: string[] = [];
    const networkSettings = cInfo.NetworkSettings.Networks;
    for (const network in networkSettings) {
      attachedNetworks.push(network);
    }

    const filteredLabels = Object.entries(labels)
      .filter(([key]) => key.startsWith('qube.') && !ContainerModel.hiddenLabels.includes(key))
      .reduce(
        (obj, [key, value]) => {
          obj[key] = value;
          return obj;
        },
        {} as { [key: string]: string }
      );

    const containerInfo: ContainerModel.containerInfo = {
      name: labels['qube.server.name'] || cInfo.Name.replace('/', ''),
      containerName: cInfo.Name.replace('/', ''),
      image: imageInfo.RepoTags ? imageInfo.RepoTags[0]! : cInfo.Image,
      id,
      game: labels['qube.server.game'] ?? '',
      gameName: game?.name ?? labels['qube.server.game'] ?? '',
      slug: labels['qube.server.slug'] || null,
      ports: portMappings.map((mapping) => String(mapping.host)),
      portMappings,
      domain,
      address: game
        ? buildAddress({ game, traefik, domain, host: getConnectionHost(), portMappings })
        : null,
      memoryLimitMb: memoryLimit ? Math.round(memoryLimit / BYTES_PER_MB) : null,
      hasConsole: Boolean(game?.console),
      hasPlayers: Boolean(game?.players),
      editable: Boolean(game && labels['qube.server.options']),
      attachedNetworks,
      labels: filteredLabels,
      environment: parseEnvironment(cInfo.Config.Env ?? []),
      createdAt: cInfo.Created,
      startedAt: cInfo.State.StartedAt,
      status: cInfo.State.Status,
    };
    return containerInfo;
  }

  /**
   * Persistent data lives in a named volume `qube-data-<id>` (removable via the API).
   * With QUBE_DATA_DIR set it is a bind mount below that host directory instead.
   */
  private static buildDataStorage(
    serverId: string,
    dataPath: string
  ): { binds: string[]; mounts: MountConfig; labels: Record<string, string> } {
    const dataDir = process.env.QUBE_DATA_DIR;
    if (dataDir) {
      return {
        binds: [`${dataDir}/${serverId}:${dataPath}`],
        mounts: [] as MountConfig,
        labels: {
          'qube.server.datapath': dataPath,
          'qube.server.datadir': `${dataDir}/${serverId}`,
        } satisfies ContainerModel.qubeLabels,
      };
    }

    const volumeName = `${DATA_VOLUME_PREFIX}${serverId}`;
    return {
      binds: [] as string[],
      // dockerode's types demand NoCopy/DriverConfig, which Docker treats as optional
      mounts: [
        {
          Type: 'volume',
          Source: volumeName,
          Target: dataPath,
          VolumeOptions: { Labels: { 'qube.volume': 'true', 'qube.server.id': serverId } },
        },
      ] as unknown as MountConfig,
      labels: {
        'qube.server.datapath': dataPath,
        'qube.server.volume': volumeName,
      } satisfies ContainerModel.qubeLabels,
    };
  }

  /**
   * Creates (does not start) the container for a resolved spec and returns its id. The image must
   * be present, see pullImage; ServerService.deploy builds the spec.
   */
  static async createContainer(spec: ContainerModel.containerSpec): Promise<string> {
    await this.verifyDockerConnection();
    const serverId = spec.serverId ?? randomId();
    let labels: Record<string, string> = { ...spec.labels };

    const binds: string[] = [];
    const mounts: MountConfig = [];
    if (spec.dataPath) {
      const storage = this.buildDataStorage(serverId, spec.dataPath);
      binds.push(...storage.binds);
      mounts.push(...storage.mounts);
      labels = { ...labels, ...storage.labels };
    }

    const portBindings: { [key: string]: Array<{ HostPort: string }> } = {};
    for (const port of spec.portBindings) {
      portBindings[`${port.container}/${port.protocol}`] = [{ HostPort: String(port.host) }];
    }
    const exposedPorts: { [key: string]: object } = {};
    for (const port of [...spec.portBindings, ...spec.internalPorts]) {
      exposedPorts[`${port.container}/${port.protocol}`] = {};
    }

    await NetworkService.ensureNetworkFor(spec.network);
    const memory = spec.memoryLimitMb ? spec.memoryLimitMb * BYTES_PER_MB : undefined;
    const containerConfig: ContainerCreateOptions = {
      name: `qube-server-${serverId}`,
      Image: spec.image,
      Env: Object.entries(spec.env).map(([key, value]) => `${key}=${value}`),
      Cmd: spec.cmd,
      Labels: labels,
      ExposedPorts: exposedPorts,
      StopTimeout: spec.stopTimeoutS,
      HostConfig: {
        Binds: binds,
        Mounts: mounts,
        PortBindings: portBindings,
        NetworkMode: spec.network,
        // Memory = MemorySwap: a hard limit that is not stretched by swap.
        Memory: memory,
        MemorySwap: memory,
      },
    };

    console.info(`Creating container ${containerConfig.name} for image ${spec.image}`);
    const container = await docker.createContainer(containerConfig);
    return container.id;
  }

  static async getContainer(containerId: string) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(`Getting container info for ID: ${containerId}`);
    return this.getContainerInfo(containerId);
  }

  static async startContainer(containerId: string) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(`Starting container with ID: ${containerId}`);
    const container = docker.getContainer(containerId);
    try {
      await container.start();
    } catch (err) {
      console.error(`Failed to start container with ID: ${containerId}; ${err}`);
      throw status(
        dockerErrorStatus(err),
        `Failed to start container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
    return this.getContainerInfo(container.id);
  }

  static async restartContainer(containerId: string) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(`Restarting container with ID: ${containerId}`);
    const container = docker.getContainer(containerId);
    try {
      await container.restart();
    } catch (err) {
      console.error(`Failed to restart container with ID: ${containerId}; ${err}`);
      throw status(
        dockerErrorStatus(err),
        `Failed to restart container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
    return this.getContainerInfo(container.id);
  }

  static async stopContainer(containerId: string, force: boolean = false) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(`${force ? 'Forcefully stopping' : 'Stopping'} container with ID: ${containerId}`);
    const container = docker.getContainer(containerId);
    try {
      if (force) await container.kill();
      else await container.stop();
    } catch (err) {
      console.error(`Failed to stop container with ID: ${containerId}; ${err}`);
      throw status(
        dockerErrorStatus(err),
        `Failed to stop container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
    return this.getContainerInfo(container.id);
  }

  static async deleteContainer(
    containerId: string,
    force: boolean = false,
    removeData: boolean = false
  ) {
    await this.verifyDockerConnection();
    const { Config, Name } = await this.inspectManaged(containerId);
    const labels = Config.Labels;
    console.info(
      `Deleting container with ID: ${containerId}, force: ${force}, removeData: ${removeData}`
    );
    const container = docker.getContainer(containerId);
    try {
      // v: also drop the image's anonymous volumes; the named data volume stays (removeData decides)
      await container.remove({ force, v: true });
    } catch (err) {
      console.error(`Failed to delete container with ID: ${containerId}; ${err}`);
      throw status(
        dockerErrorStatus(err),
        `Failed to delete container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }

    await this.removeSrvRecord(labels);
    if (removeData) {
      await this.removeServerData(containerId, labels);
      const key = serverKeyOf(Name, containerId);
      const { dir } = readBackupConfig();
      await removeServerBackups(dir, key);
      await deleteAutomation(dir, key);
    }
    return containerId;
  }

  /** Best effort: a record left behind only points to a free port, deleting the server must not fail. */
  private static async removeSrvRecord(labels: Record<string, string>) {
    const name = labels[SRV_LABEL];
    if (!name) return;
    try {
      // Only the provider is needed: the record goes whether or not there is a game host now.
      const dns = readDnsProvider();
      if (dns) await DnsService.deleteSrv(dns, name);
    } catch (err) {
      console.warn(`${describeDnsError(err)}; remove it by hand`);
    }
  }

  private static async removeServerData(containerId: string, labels: Record<string, string>) {
    const volumeName = labels['qube.server.volume'];
    if (!volumeName) {
      console.info(
        `Container ${containerId} has no Qube volume, data not removed (${labels['qube.server.datadir'] ?? 'no data path'}).`
      );
      return;
    }

    try {
      const volume = docker.getVolume(volumeName);
      const volumeInfo = await volume.inspect();
      if (volumeInfo.Labels?.['qube.volume'] !== 'true') {
        console.warn(`Volume ${volumeName} is not managed by Qube, not removing it.`);
        return;
      }
      await volume.remove();
    } catch (err) {
      console.error(`Failed to remove volume ${volumeName}; ${err}`);
      throw status(
        500,
        `Container ${containerId} was deleted, but its volume ${volumeName} could not be removed; ${err}` satisfies ContainerModel.response
      );
    }
  }

  static async listContainers(game?: string): Promise<ContainerModel.containerInfo[]> {
    await this.verifyDockerConnection();
    console.info(`Listing containers`);
    const label = game ? ['qube.server.game=' + game] : ['qube.server'];
    const containers = await docker.listContainers({
      all: true,
      filters: {
        label: label,
      },
    });
    const containerInfos = containers.map(async (c) => {
      return await this.getContainerInfo(c.Id);
    });
    return await Promise.all(containerInfos);
  }

  static async getLogs(
    containerId: string,
    stdout: boolean = true,
    stderr: boolean = false,
    tail: number = 50
  ) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(
      `Getting logs for container with ID: ${containerId}, stdout: ${stdout}, stderr: ${stderr}, tail: ${tail}`
    );
    const container = docker.getContainer(containerId);
    try {
      const logBuffer = await container.logs({ tail, stdout, stderr });
      return { logs: demuxDockerStream(logBuffer).combined };
    } catch (err) {
      console.error(`Failed to get logs for container with ID: ${containerId}; ${err}`);
      throw status(
        404,
        `Failed to get logs for container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
  }

  /** Follows the log of a container (also a stopped one: its last lines, then the end). */
  static async openLogFeed(containerId: string, tail: number): Promise<LogFeed> {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    const container = docker.getContainer(containerId);
    try {
      const { Config } = await container.inspect();
      const stream = await container.logs({
        follow: true,
        stdout: true,
        stderr: true,
        tail,
      });
      return {
        subscribe({ onLine, onEnd }) {
          const decoder = createLogLineDecoder(Boolean(Config.Tty));
          let ended = false;
          const end = () => {
            if (ended) return;
            ended = true;
            decoder.flush().forEach(onLine);
            onEnd();
          };
          stream.on('data', (chunk: Buffer) => decoder.push(chunk).forEach(onLine));
          stream.on('end', end);
          stream.on('close', end);
          stream.on('error', end);
          // Closes the connection to Docker; a plain unsubscribe would leave the follow request open.
          return () => (stream as Readable).destroy();
        },
      };
    } catch (err) {
      console.error(`Failed to follow logs of container with ID: ${containerId}; ${err}`);
      throw status(
        404,
        `Failed to follow logs of container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
  }

  private static async assertRunning(containerId: string) {
    const { State } = await docker.getContainer(containerId).inspect();
    if (!State.Running) {
      throw status(
        409,
        `Container with ID ${containerId} is not running.` satisfies ContainerModel.response
      );
    }
  }

  /** Players online, read through the game's own command (see GameDefinition.players). */
  static async getPlayers(containerId: string): Promise<ContainerModel.playerList> {
    await this.verifyDockerConnection();
    const labels = await this.ensureContainerIsManaged(containerId);
    const game = getGame(labels['qube.server.game'] ?? '');
    if (!game?.players) {
      throw status(
        400,
        `This server (${game?.name ?? 'unknown game'}) has no player list.` satisfies ContainerModel.response
      );
    }
    await this.assertRunning(containerId);

    const { result, exitCode } = await this.execInContainer(containerId, game.players.command);
    if (exitCode !== 0) {
      // Typically the game server is still starting and does not accept the console connection yet.
      throw status(
        409,
        `The player list is not available (yet): ${result.trim()}` satisfies ContainerModel.response
      );
    }
    return game.players.parse(result);
  }

  /** CPU and memory of a running container; 409 when it is not running. */
  static async getStats(containerId: string): Promise<ContainerModel.stats> {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    return this.readStats(containerId);
  }

  private static async readStats(containerId: string): Promise<ContainerModel.stats> {
    const container = docker.getContainer(containerId);
    // stream: false makes Docker wait ~1 s for a second sample, the CPU percentage needs the delta.
    const [info, sample] = await Promise.all([
      container.inspect(),
      container.stats({ stream: false }) as Promise<unknown> as Promise<DockerStatsSample>,
    ]);
    if (!info.State.Running) {
      throw status(
        409,
        `Container with ID ${containerId} is not running.` satisfies ContainerModel.response
      );
    }
    return computeContainerStats(sample, info.HostConfig.Memory ?? 0);
  }

  /** Stats of all running servers by container id; a server whose stats fail is left out. */
  static async getAllStats(): Promise<Record<string, ContainerModel.stats>> {
    await this.verifyDockerConnection();
    const running = await docker.listContainers({
      filters: { label: ['qube.server'], status: ['running'] },
    });
    const results = await Promise.allSettled(
      running.map(async (c) => [c.Id, await this.readStats(c.Id)] as const)
    );
    return Object.fromEntries(results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
  }

  static async execInContainer(containerId: string, dockerCmd: string | string[]) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);

    if (typeof dockerCmd === 'string') {
      dockerCmd = dockerCmd.split(' ');
    }

    console.info(
      `Executing command in container with ID: ${containerId}, cmd: ${dockerCmd.join(' ')}`
    );

    const container = docker.getContainer(containerId);
    try {
      const execInstance = await container.exec({
        Cmd: dockerCmd,
        AttachStdout: true,
        AttachStderr: true,
      });
      const outputStream = await execInstance.start({
        Detach: false,
      });
      const output = await outputStream.toArray();
      const outputStr = demuxDockerStream(Buffer.concat(output)).combined;
      console.debug(outputStr);
      const { ExitCode } = await execInstance.inspect();
      return { result: outputStr, exitCode: ExitCode ?? undefined };
    } catch (err) {
      console.error('Failed to exec command in container:', err);
      throw status(
        400,
        `Failed to exec command in container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
  }

  /** Runs `input` in the game's console (e.g. RCON), as defined by the game of the container. */
  static async runConsoleCommand(containerId: string, input: string) {
    await this.verifyDockerConnection();
    const labels = await this.ensureContainerIsManaged(containerId);
    const game = getGame(labels['qube.server.game'] ?? '');
    if (!game?.console) {
      throw status(
        400,
        `This server (${game?.name ?? 'unknown game'}) has no console.` satisfies ContainerModel.response
      );
    }
    return this.execInContainer(containerId, game.console.command(input));
  }

  /** Slugs of all servers with a domain (web games, SRV records), running or stopped. */
  static async listSlugs(): Promise<Set<string>> {
    await this.verifyDockerConnection();
    const containers = await docker.listContainers({
      all: true,
      filters: { label: ['qube.server'] },
    });
    return new Set(
      containers.flatMap((c) => {
        const slug = c.Labels['qube.server.slug'];
        const game = getGame(c.Labels['qube.server.game'] ?? '');
        return slug && serverDomainOf(game, c.Labels) ? [slug] : [];
      })
    );
  }

  /** The server's data directory as tar archive stream (works for stopped containers, too). */
  static async openDataArchive(
    containerId: string
  ): Promise<{ archive: Readable; labels: Record<string, string> }> {
    await this.verifyDockerConnection();
    const labels = await this.ensureContainerIsManaged(containerId);
    const dataPath = labels['qube.server.datapath'];
    if (!dataPath) {
      throw status(
        404,
        `Container with ID ${containerId} has no persistent data.` satisfies ContainerModel.response
      );
    }
    try {
      const archive = await docker.getContainer(containerId).getArchive({ path: dataPath });
      return { archive: archive as Readable, labels };
    } catch (err) {
      console.error(`Failed to read the data of container with ID: ${containerId}; ${err}`);
      throw status(
        500,
        `Failed to back up container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
  }

  /** Streams the server's data directory as tar archive for a download. */
  static async backupData(containerId: string) {
    console.info(`Creating backup of the data of container with ID: ${containerId}`);
    const { archive, labels } = await this.openDataArchive(containerId);
    return {
      stream: Readable.toWeb(archive) as unknown as ReadableStream,
      fileName: buildBackupFileName(labels['qube.server.name'] ?? containerId),
    };
  }

  /**
   * Deletes everything inside `dataPath` of a stopped container: a throwaway container mounts the
   * same volumes and empties the folder (a stopped container cannot exec).
   */
  static async clearDataDirectory(containerId: string, dataPath: string) {
    await this.verifyDockerConnection();
    await this.pullImage(HELPER_IMAGE);
    const helper = await docker.createContainer({
      Image: HELPER_IMAGE,
      Cmd: ['find', dataPath, '-mindepth', '1', '-delete'],
      Labels: { 'qube.helper': 'clear-data' },
      HostConfig: { VolumesFrom: [containerId], NetworkMode: 'none' },
    });
    try {
      await helper.start();
      const { StatusCode } = await helper.wait();
      if (StatusCode !== 0)
        throw new Error(`clearing ${dataPath} failed (exit code ${StatusCode})`);
    } finally {
      await helper.remove({ force: true });
    }
  }

  /** Extracts a tar archive (optionally gzipped) into `path` of the container. */
  static async extractArchive(containerId: string, archive: Readable, path: string) {
    await this.verifyDockerConnection();
    await docker.getContainer(containerId).putArchive(archive, { path });
  }

  static async renameContainer(containerId: string, name: string) {
    await docker.getContainer(containerId).rename({ name });
  }

  static async putFiles(containerId: string, targetPath: string, files: File[]) {
    await this.verifyDockerConnection();
    await this.ensureContainerIsManaged(containerId);
    console.info(
      `Putting files into container with ID: ${containerId}, targetPath: ${targetPath}, number of files: ${files.length}`
    );

    const container = docker.getContainer(containerId);
    const pack = tar.pack();

    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      pack.entry({ name: file.name }, buffer);
    }

    pack.finalize();

    try {
      await container.putArchive(pack, { path: targetPath });
      return containerId;
    } catch (err) {
      console.error('Failed to put files into container:', err);
      throw status(
        400,
        `Failed to put files into container with ID: ${containerId}; ${err}` satisfies ContainerModel.response
      );
    }
  }
}
