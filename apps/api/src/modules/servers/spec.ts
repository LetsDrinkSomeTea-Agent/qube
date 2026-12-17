import { getSecretOptionNames, omitSecretOptions } from '../../games/options';
import { containerPortOf, planPortSpecs, protocolsOf, requireHostPort } from '../../games/ports';
import type { AnyGame, GameContext, PortSpec } from '../../games/types';
import type { PortMapping } from '../../utils/connection';
import { buildTraefikLabels } from '../../utils/traefik';
import type { ContainerModel } from '../container/model';

/** Offsets of the ports a spec covers: [0] for a single port, [0, 1] for a range of two. */
function expandRange(spec: PortSpec): number[] {
  return Array.from({ length: spec.count ?? 1 }, (_, i) => i);
}

export interface SpecInput {
  game: AnyGame;
  /** Validated options including secrets, see parseGameOptions. */
  options: Record<string, unknown>;
  /** Operator secrets copied from the API process, see GameDefinition.requiresSecrets. */
  secrets: Record<string, string>;
  name: string;
  image: string;
  /** Subdomain label and domain; only web games have them. */
  slug: string | null;
  domain: string | null;
  traefik: boolean;
  /** Docker network of the container; Traefik reaches web games through it. */
  network: string;
  /** First host port per PortSpec name: freshly allocated, or taken over from a running server. */
  hostPorts: Record<string, number>;
  /** Set to keep the identity (and so the data volume) of an existing server. */
  serverId?: string;
}

const PORTS_LABEL = 'qube.server.ports';

/**
 * The host ports a server was created with, from its labels; empty for servers created before
 * the label existed (their container ports are the ones the game declares).
 */
export function readAssignedPorts(labels: Record<string, string>): Record<string, number> {
  try {
    return JSON.parse(labels[PORTS_LABEL] ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

/** The first host port of each named mapping (a range counts by its lowest port). */
export function hostPortsOf(mappings: PortMapping[]): Record<string, number> {
  const hostPorts: Record<string, number> = {};
  for (const { name, host } of mappings) {
    hostPorts[name] = Math.min(hostPorts[name] ?? host, host);
  }
  return hostPorts;
}

/**
 * Labels that make a server editable later: the options without secrets, and the names of the
 * secrets that are set (their values live in the container's env/cmd only).
 */
function buildOptionLabels(game: AnyGame, options: Record<string, unknown>) {
  const secretsSet = getSecretOptionNames(game.options).filter(
    (name) => options[name] !== undefined && options[name] !== ''
  );
  return {
    'qube.server.options': JSON.stringify(omitSecretOptions(game.options, options)),
    'qube.server.secrets': JSON.stringify(secretsSet),
  } satisfies ContainerModel.qubeLabels;
}

/** Assembles the container spec from a game definition; pure, so deploy and update share it. */
export function buildContainerSpec(
  input: SpecInput,
  env: Record<string, string | undefined> = process.env
): ContainerModel.containerSpec {
  const { game, options, name, slug, domain, hostPorts } = input;
  const portSpecs = planPortSpecs(game, input.traefik);
  const ctx: GameContext = { name, slug, domain, hostPorts };

  const labels: ContainerModel.qubeLabels = {
    'qube.server': 'true',
    'qube.server.game': game.id,
    'qube.server.name': name,
    // Ports with `sameAsHost` have no fixed container port to recognise them by (readPortMappings).
    [PORTS_LABEL]: JSON.stringify(hostPorts),
    ...(slug ? { 'qube.server.slug': slug } : {}),
    ...(domain ? { 'qube.server.domain': domain } : {}),
    ...buildOptionLabels(game, options),
    ...(input.traefik && game.http && slug && domain
      ? buildTraefikLabels({ slug, domain, port: game.http.port, network: input.network }, env)
      : {}),
  };

  return {
    name,
    serverId: input.serverId,
    image: input.image,
    network: input.network,
    labels,
    env: { ...game.env(options, ctx), ...input.secrets },
    cmd: game.cmd?.(options),
    portBindings: portSpecs.flatMap((spec) => {
      if (spec.internal) return [];
      const host = requireHostPort(hostPorts, spec.name);
      return protocolsOf(spec).flatMap((protocol) =>
        expandRange(spec).map((offset) => ({
          host: host + offset,
          container: containerPortOf(spec, host) + offset,
          protocol,
        }))
      );
    }),
    internalPorts: portSpecs.flatMap((spec) =>
      spec.internal
        ? expandRange(spec).map((offset) => ({
            container: spec.container + offset,
            protocol: spec.protocol,
          }))
        : []
    ),
    dataPath: game.dataPath,
    memoryLimitMb: game.memory?.(options).limitMb,
    stopTimeoutS: game.stopTimeoutS,
  };
}
