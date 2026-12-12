import type { ContainerCreateOptions } from 'dockerode';
import { randomId } from 'elysia/utils';
import { status } from 'elysia';
import { ContainerService, docker } from '../../modules/container/service';
import type { ContainerModel } from '../../modules/container/model';

const TEST_IMAGE = 'busybox';
const SEARCH_RANGE = 1000;

type Protocol = 'tcp' | 'udp';
type PortSpec = { port: number; protocol: Protocol };

export function parsePortSpec(spec: string | number): PortSpec {
  const [portPart, protocolPart = 'tcp'] = String(spec).split('/');
  const port = parseInt(portPart!, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw status(400, `Invalid port: ${spec}`);
  }
  if (protocolPart !== 'tcp' && protocolPart !== 'udp') {
    throw status(400, `Invalid protocol in port: ${spec}`);
  }
  return { port, protocol: protocolPart };
}

export class PortUtils {
  /**
   * Host ports bound by any container, including stopped ones (a stopped server keeps its port).
   * Entries look like '25565/tcp'.
   */
  static async getReservedHostPorts(): Promise<Set<string>> {
    const containers = await docker.listContainers({ all: true });
    // allSettled: ein Container kann zwischen list und inspect verschwinden (z. B. Port-Testcontainer).
    const results = await Promise.allSettled(
      containers.map((c) => docker.getContainer(c.Id).inspect())
    );
    const inspections = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));

    const reserved = new Set<string>();
    for (const info of inspections) {
      const bindings = info.HostConfig.PortBindings ?? {};
      for (const [containerPort, hosts] of Object.entries(bindings) as [
        string,
        { HostPort?: string }[] | null,
      ][]) {
        const protocol = containerPort.split('/')[1] ?? 'tcp';
        for (const host of hosts ?? []) {
          if (host.HostPort) reserved.add(`${host.HostPort}/${protocol}`);
        }
      }
    }
    return reserved;
  }

  /** Verifies a candidate by binding it with a short-lived container (catches non-Docker users). */
  static async isPortBindable({ port, protocol }: PortSpec): Promise<boolean> {
    const labels: ContainerModel.qubeLabels = { 'qube.port.test': 'true' };
    const containerConfig: ContainerCreateOptions = {
      name: `qube-port-test-${randomId()}`,
      Image: TEST_IMAGE,
      Labels: labels,
      HostConfig: {
        PortBindings: { [`1337/${protocol}`]: [{ HostPort: port.toString() }] },
      },
    };

    const container = await docker.createContainer(containerConfig);
    try {
      await container.start();
      return true;
    } catch (err) {
      console.log(`Port ${port}/${protocol} is not available: ${err}`);
      return false;
    } finally {
      await container.remove({ force: true });
    }
  }

  /**
   * Returns the first free host port at or after `startPort` ('25565/tcp', '19132/udp'; tcp by default).
   * shortcut: concurrent deployments can pick the same port (no reservation), add a lock if that matters.
   */
  static async getPortOrNextFree(startPort: string | number): Promise<number> {
    const { port: first, protocol } = parsePortSpec(startPort);
    const last = Math.min(first + SEARCH_RANGE, 65535);
    const reserved = await this.getReservedHostPorts();
    await ContainerService.pullImage(TEST_IMAGE);

    for (let port = first; port <= last; port++) {
      if (reserved.has(`${port}/${protocol}`)) continue;
      if (await this.isPortBindable({ port, protocol })) return port;
    }
    throw status(500, `No free ${protocol} ports found in range ${first}-${last}`);
  }
}
