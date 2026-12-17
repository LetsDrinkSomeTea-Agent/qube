import type { ContainerCreateOptions } from 'dockerode';
import { randomId } from 'elysia/utils';
import { status } from 'elysia';
import { ContainerService, docker } from '../../modules/container/service';
import type { ContainerModel } from '../../modules/container/model';
import { protocolsOf } from '../../games/ports';
import type { PortSpec, Protocol } from '../../games/types';

const TEST_IMAGE = 'busybox';
const SEARCH_RANGE = 1000;
const MAX_PORT = 65535;

/** Host ports as '<port>/<protocol>', e.g. '25565/tcp'. */
export type ReservedPorts = Set<string>;

/** Inclusive span of host ports servers may use (QUBE_PORT_RANGE), e.g. the ports a tunnel forwards. */
export interface PortRange {
  from: number;
  to: number;
}

/** Parses 'FROM-TO' (inclusive); empty means no limit. Throws on anything else, a typo must not go unnoticed. */
export function parsePortRange(value: string | undefined): PortRange | null {
  if (!value?.trim()) return null;
  const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(value);
  const from = Number(match?.[1]);
  const to = Number(match?.[2]);
  if (!match || from < 1 || to > MAX_PORT || from > to) {
    throw new Error(`QUBE_PORT_RANGE must look like 25000-25099, got '${value}'`);
  }
  return { from, to };
}

export function getPortRange(
  env: Record<string, string | undefined> = process.env
): PortRange | null {
  return parsePortRange(env.QUBE_PORT_RANGE);
}

/** Where the search starts: the wished port when the range allows it, else the start of the range. */
export function searchStart(wished: number, count: number, range: PortRange | null): number {
  if (!range) return wished;
  return wished >= range.from && wished + count - 1 <= range.to ? wished : range.from;
}

/** Keys of `count` consecutive ports from `start`, once per protocol. */
function portKeys(start: number, count: number, protocols: Protocol[]): string[] {
  return protocols.flatMap((protocol) =>
    Array.from({ length: count }, (_, i) => `${start + i}/${protocol}`)
  );
}

/**
 * First start port at or after `from` where `count` consecutive ports are free (not reserved) for
 * every one of the protocols. Looks at most SEARCH_RANGE ports ahead and, with `to`, never past it
 * (the last port of the range included); null when nothing fits.
 */
export function findFreePortRange(params: {
  from: number;
  /** Last port the range may use (inclusive). */
  to?: number;
  count: number;
  protocols: Protocol[];
  reserved: ReservedPorts;
}): number | null {
  const { from, count, protocols, reserved } = params;
  const lastPort = Math.min(params.to ?? MAX_PORT, MAX_PORT);
  const lastStart = Math.min(from + SEARCH_RANGE, lastPort - count + 1);
  for (let start = from; start <= lastStart; start++) {
    if (portKeys(start, count, protocols).every((key) => !reserved.has(key))) return start;
  }
  return null;
}

export class PortUtils {
  /**
   * Host ports bound by any container, including stopped ones (a stopped server keeps its port).
   * Entries look like '25565/tcp'.
   */
  static async getReservedHostPorts(): Promise<ReservedPorts> {
    const containers = await docker.listContainers({ all: true });
    // allSettled: ein Container kann zwischen list und inspect verschwinden (z. B. Port-Testcontainer).
    const results = await Promise.allSettled(
      containers.map((c) => docker.getContainer(c.Id).inspect())
    );
    const inspections = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));

    const reserved: ReservedPorts = new Set();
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

  /** Verifies candidates by binding them all with one short-lived container (catches non-Docker users). */
  static async isRangeBindable(
    start: number,
    count: number,
    protocols: Protocol[]
  ): Promise<boolean> {
    const labels: ContainerModel.qubeLabels = { 'qube.port.test': 'true' };
    const portBindings: Record<string, { HostPort: string }[]> = {};
    for (const protocol of protocols) {
      for (let i = 0; i < count; i++) {
        portBindings[`${1337 + i}/${protocol}`] = [{ HostPort: String(start + i) }];
      }
    }
    const containerConfig: ContainerCreateOptions = {
      name: `qube-port-test-${randomId()}`,
      Image: TEST_IMAGE,
      Labels: labels,
      HostConfig: { PortBindings: portBindings },
    };

    const container = await docker.createContainer(containerConfig);
    try {
      await container.start();
      return true;
    } catch (err) {
      console.log(`Ports ${start}+${count}/${protocols.join('+')} are not available: ${err}`);
      return false;
    } finally {
      await container.remove({ force: true });
    }
  }

  /**
   * Picks a host port (range) per spec: the container port if free, otherwise the next free range
   * (contiguous, free for all protocols of the spec). With QUBE_PORT_RANGE only ports inside it.
   * Returns the first host port of each spec by name. Internal specs are skipped.
   * Not safe on its own against concurrent calls: callers serialize allocation + container creation
   * (see modules/servers/service.ts).
   */
  static async allocate(
    specs: PortSpec[],
    range: PortRange | null = getPortRange()
  ): Promise<Record<string, number>> {
    const published = specs.filter((spec) => !spec.internal);
    if (published.length === 0) return {};

    const reserved = await this.getReservedHostPorts();
    await ContainerService.pullImage(TEST_IMAGE);

    const hostPorts: Record<string, number> = {};
    for (const spec of published) {
      const count = spec.count ?? 1;
      const protocols = protocolsOf(spec);
      let from = searchStart(spec.container, count, range);
      // A wished port inside the range starts the search there; the ports before it come second.
      let wrapped = !range || from === range.from;
      for (;;) {
        const start = findFreePortRange({ from, to: range?.to, count, protocols, reserved });
        if (start === null && !wrapped && range) {
          wrapped = true;
          from = range.from;
          continue;
        }
        if (start === null) {
          const where = range ? `in ${range.from}-${range.to} (QUBE_PORT_RANGE)` : `near ${from}`;
          throw status(500, `No free ${protocols.join('/')} ports found for ${spec.name} ${where}`);
        }
        if (await this.isRangeBindable(start, count, protocols)) {
          for (const key of portKeys(start, count, protocols)) reserved.add(key);
          hostPorts[spec.name] = start;
          break;
        }
        from = start + 1;
      }
    }
    return hostPorts;
  }
}
