import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import type { ContainerCreateOptions } from 'dockerode';
import { demuxDockerStream } from '../../utils/docker-stream';
import { docker } from '../container/service';
import { lastLogLines, parseLatestHandshake, serverFactsOf, type ServerFacts } from './status';
import type { ActiveTunnel } from './store';

export const SIDECAR_NAME = 'qube-tunnel';
const SIDECAR_LABEL = 'qube.tunnel';
const HASH_LABEL = 'qube.tunnel.hash';
const INTERFACE = 'wg-qube';
const STOP_TIMEOUT_S = 10;
const NOT_FOUND = 404;
const NOT_MODIFIED = 304;

/** Changes whenever the sidecar has to be created anew: code, subnet or the image (entrypoint). */
export function sidecarHash(params: { code: string; subnet: string; image: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([params.code, params.subnet, params.image]))
    .digest('hex')
    .slice(0, 16);
}

/**
 * The tunnel companion: the API's own image with the entrypoint of apps/tunnel, on the host network
 * with NET_ADMIN (WireGuard interface and policy routing of the tunnel network). The private key
 * only goes into the environment, never into labels or logs.
 */
export function buildSidecarSpec(params: {
  tunnel: ActiveTunnel;
  subnet: string;
  image: string;
}): ContainerCreateOptions {
  const { tunnel, subnet, image } = params;
  const { endpoint, peerPublicKey, privateKey } = tunnel.connection;
  return {
    name: SIDECAR_NAME,
    Image: image,
    Entrypoint: ['/bin/sh', '/app/apps/tunnel/entrypoint.sh'],
    Env: [
      `QUBE_TUNNEL_ENDPOINT=${endpoint}`,
      `QUBE_TUNNEL_PEER_PUBLIC_KEY=${peerPublicKey}`,
      `QUBE_TUNNEL_PRIVATE_KEY=${privateKey}`,
      `QUBE_TUNNEL_SUBNET=${subnet}`,
    ],
    Labels: {
      [SIDECAR_LABEL]: 'true',
      [HASH_LABEL]: sidecarHash({ code: tunnel.code, subnet, image }),
    },
    HostConfig: {
      NetworkMode: 'host',
      CapAdd: ['NET_ADMIN'],
      RestartPolicy: { Name: 'unless-stopped' },
    },
  };
}

/** Image of the API container itself (the container id is its host name), else QUBE_TUNNEL_IMAGE. */
async function resolveImage(env: Record<string, string | undefined> = process.env) {
  try {
    return (await docker.getContainer(hostname()).inspect()).Image;
  } catch (error) {
    const fallback = env.QUBE_TUNNEL_IMAGE?.trim();
    if (fallback) return fallback;
    throw new Error(
      `Cannot tell which image the tunnel container should use (the API does not run in Docker: ${error}). Set QUBE_TUNNEL_IMAGE.`
    );
  }
}

function isStatus(error: unknown, code: number): boolean {
  return (error as { statusCode?: number } | null)?.statusCode === code;
}

/** The tunnel container's inspection; null when it does not exist. */
export async function inspectSidecar() {
  try {
    return await docker.getContainer(SIDECAR_NAME).inspect();
  } catch (error) {
    if (isStatus(error, NOT_FOUND)) return null;
    throw error;
  }
}

/** Stops (the entrypoint cleans up interface and rules) and removes the container; fine if it is gone. */
export async function removeSidecar(): Promise<void> {
  const container = docker.getContainer(SIDECAR_NAME);
  try {
    await container.stop({ t: STOP_TIMEOUT_S });
  } catch (error) {
    if (!isStatus(error, NOT_MODIFIED) && !isStatus(error, NOT_FOUND)) throw error;
  }
  try {
    await container.remove({ force: true });
  } catch (error) {
    if (!isStatus(error, NOT_FOUND)) throw error;
  }
}

/** Makes sure a running container matching the saved tunnel exists: keeps it, starts it, or replaces it. */
export async function ensureSidecar(tunnel: ActiveTunnel, subnet: string): Promise<void> {
  const spec = buildSidecarSpec({ tunnel, subnet, image: await resolveImage() });
  const existing = await inspectSidecar();
  if (existing && existing.Config.Labels?.[HASH_LABEL] === spec.Labels?.[HASH_LABEL]) {
    if (!existing.State.Running) await docker.getContainer(SIDECAR_NAME).start();
    return;
  }
  if (existing) await removeSidecar();
  const created = await docker.createContainer(spec);
  await created.start();
}

/** Newest handshake from inside the container; null when none yet. */
export async function readHandshake(): Promise<Date | null> {
  const exec = await docker
    .getContainer(SIDECAR_NAME)
    .exec({ Cmd: ['wg', 'show', INTERFACE, 'latest-handshakes'], AttachStdout: true });
  const output = await (await exec.start({ Detach: false })).toArray();
  return parseLatestHandshake(demuxDockerStream(Buffer.concat(output)).stdout);
}

/** The last lines of the container log, null when empty. */
export async function readSidecarLog(): Promise<string | null> {
  const log = await docker
    .getContainer(SIDECAR_NAME)
    .logs({ stdout: true, stderr: true, tail: 20 });
  return lastLogLines(demuxDockerStream(log).combined);
}

/** All qube servers with what the tunnel check needs. */
export async function listServerFacts(): Promise<ServerFacts[]> {
  const containers = await docker.listContainers({
    all: true,
    filters: { label: ['qube.server'] },
  });
  const results = await Promise.allSettled(
    containers.map((c) => docker.getContainer(c.Id).inspect())
  );
  return results.flatMap((r) => {
    const facts = r.status === 'fulfilled' ? serverFactsOf(r.value) : null;
    return facts ? [facts] : [];
  });
}
