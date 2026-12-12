import { status } from 'elysia';
import { getGame } from '../../games';
import { parseGameOptions } from '../../games/options';
import { planPortSpecs } from '../../games/ports';
import type { AnyGame, GameContext, PortSpec } from '../../games/types';
import { buildDomain, getRootDomain } from '../../utils/connection';
import { PortUtils } from '../../utils/ports';
import { isValidSubdomain, makeUniqueSlug, slugify, isSlugTaken } from '../../utils/slug';
import { buildTraefikLabels, isTraefikActive } from '../../utils/traefik';
import { ContainerModel } from '../container/model';
import { ContainerService, NetworkService } from '../container/service';
import type { ServerModel } from './model';

/** Copies the env vars a game needs from the API process (e.g. CF_API_KEY); fails if one is missing. */
function readSecrets(game: AnyGame, options: Record<string, unknown>): Record<string, string> {
  const secrets: Record<string, string> = {};
  for (const name of game.requiresSecrets?.(options) ?? []) {
    const value = process.env[name];
    if (!value) throw status(500, `${name} is not set on the server`);
    secrets[name] = value;
  }
  return secrets;
}

/** Offsets of the ports a spec covers: [0] for a single port, [0, 1] for a range of two. */
function expandRange(spec: PortSpec): number[] {
  return Array.from({ length: spec.count ?? 1 }, (_, i) => i);
}

async function resolveSlug(name: string, subdomain: string | undefined): Promise<string> {
  const taken = await ContainerService.listSlugs();
  if (subdomain === undefined) return makeUniqueSlug(slugify(name), taken);

  if (!isValidSubdomain(subdomain)) {
    throw status(
      400,
      'subdomain: use 1-40 lower-case letters, digits or dashes (no dash at the ends)'
    );
  }
  if (isSlugTaken(subdomain, taken))
    throw status(409, `subdomain: '${subdomain}' is already in use`);
  return subdomain;
}

export class ServerService {
  /** Creates a server of the given game: validates options, picks slug and ports, builds the container. */
  static async deploy(body: ServerModel.createBody): Promise<ContainerModel.containerInfo> {
    const game = getGame(body.game);
    if (!game) throw status(404, `Unknown game '${body.game}'`);

    const options = parseGameOptions(game, body.options, { name: body.name });
    const secrets = readSecrets(game, options);
    const slug = await resolveSlug(body.name, body.subdomain);
    const domain = buildDomain(slug, getRootDomain());
    const traefik = Boolean(game.http) && isTraefikActive();

    const portSpecs = planPortSpecs(game, traefik);
    const hostPorts = await PortUtils.allocate(portSpecs);
    const ctx: GameContext = { name: body.name, slug, domain, hostPorts };

    const labels: ContainerModel.qubeLabels = {
      'qube.server': 'true',
      'qube.server.game': game.id,
      'qube.server.name': body.name,
      'qube.server.slug': slug,
      ...(domain ? { 'qube.server.domain': domain } : {}),
      ...(traefik && game.http && domain
        ? buildTraefikLabels({
            slug,
            domain,
            port: game.http.port,
            network: NetworkService.getNetworkName(),
          })
        : {}),
    };

    return ContainerService.createContainer({
      name: body.name,
      image: typeof game.image === 'function' ? game.image(options) : game.image,
      labels,
      env: { ...game.env(options, ctx), ...secrets },
      cmd: game.cmd?.(options),
      portBindings: portSpecs.flatMap((spec) =>
        spec.internal
          ? []
          : expandRange(spec).map((offset) => ({
              host: hostPorts[spec.name]! + offset,
              container: spec.container + offset,
              protocol: spec.protocol,
            }))
      ),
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
      startOnDeploy: body.startOnDeploy ?? false,
    });
  }
}
