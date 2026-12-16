import { status } from 'elysia';
import { getGame } from '../../games';
import { parseGameOptions } from '../../games/options';
import { planPortSpecs } from '../../games/ports';
import type { AnyGame } from '../../games/types';
import { buildDomain, getRootDomain, SRV_LABEL } from '../../utils/connection';
import { DnsService, readDnsConfig, srvRecordName } from '../../utils/dns';
import { PortUtils } from '../../utils/ports';
import { isValidSubdomain, makeUniqueSlug, slugify, isSlugTaken } from '../../utils/slug';
import { isTraefikActive } from '../../utils/traefik';
import { ContainerModel } from '../container/model';
import { ContainerService, NetworkService } from '../container/service';
import { deployJobs } from './jobs';
import { buildContainerSpec, readAssignedPorts } from './spec';
import type { ServerModel } from './model';

/**
 * Port choice and container creation run one at a time: the created container's port bindings
 * reserve the ports, so a parallel deployment cannot pick the same ones.
 */
let creationQueue: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const result = creationQueue.then(task);
  creationQueue = result.catch(() => undefined);
  return result;
}

/** Copies the env vars a game needs from the API process (e.g. CF_API_KEY); fails if one is missing. */
export function readSecrets(
  game: AnyGame,
  options: Record<string, unknown>
): Record<string, string> {
  const secrets: Record<string, string> = {};
  for (const name of game.requiresSecrets?.(options) ?? []) {
    const value = process.env[name];
    if (!value) throw status(500, `${name} is not set on the server`);
    secrets[name] = value;
  }
  return secrets;
}

/** Slugs of deployments that are still running; their containers do not exist yet. */
const pendingSlugs = new Set<string>();

async function resolveSlug(name: string, subdomain: string | undefined): Promise<string> {
  const taken = new Set([...(await ContainerService.listSlugs()), ...pendingSlugs]);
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

/** Web games get a subdomain, games with an SRV record too when DNS automation is on. */
function hasOwnDomain(game: AnyGame): boolean {
  return Boolean(game.http || (game.srv && readDnsConfig() && getRootDomain()));
}

/**
 * The SRV record of a new server (see GameDefinition.srv). A failure only costs the short address:
 * the server is then shown as `<host>:<port>`.
 */
async function createSrvRecord(game: AnyGame, spec: ContainerModel.containerSpec) {
  const dns = readDnsConfig();
  const domain = spec.labels['qube.server.domain'];
  const srv = game.srv;
  if (!dns || !domain || !srv || game.http) return null;
  const portSpec = game.ports.find((p) => p.name === srv.port);
  const port = readAssignedPorts(spec.labels)[srv.port];
  if (!portSpec || port === undefined) return null;
  const name = srvRecordName({
    service: srv.service,
    protocol: portSpec.protocol,
    domain,
    zone: dns.zone,
  });
  if (!name) {
    console.warn(`DNS: ${domain} is not inside QUBE_DNS_ZONE ${dns.zone}, no SRV record`);
    return null;
  }
  try {
    await DnsService.setSrv(dns, name, port);
    console.info(`DNS: SRV ${name} -> ${dns.target}:${port}`);
    return { dns, name };
  } catch (error) {
    console.warn(describeError(error));
    return null;
  }
}

/** Message of whatever a deployment step threw (HTTP-style `status()` errors or plain errors). */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  const response = (error as { response?: unknown } | null)?.response;
  return typeof response === 'string' ? response : String(error);
}

/** Everything the background part of a deployment needs; produced by the validation. */
interface DeployPlan {
  body: ServerModel.createBody;
  game: AnyGame;
  options: Record<string, unknown>;
  secrets: Record<string, string>;
  /** Subdomain label; only web games have one. */
  slug: string | null;
}

export class ServerService {
  /**
   * Validates the request (400/404/409 as errors), then creates the server in the background:
   * pull the image if needed, pick ports, create and optionally start the container.
   * Returns the id of the job that reports the progress (see deployJobs).
   */
  static async deploy(body: ServerModel.createBody): Promise<{ jobId: string }> {
    const plan = await this.validate(body);
    const job = deployJobs.create({ game: plan.game.id, name: body.name });
    if (plan.slug) pendingSlugs.add(plan.slug);
    void this.run(job.id, plan);
    return { jobId: job.id };
  }

  private static async validate(body: ServerModel.createBody): Promise<DeployPlan> {
    const game = getGame(body.game);
    if (!game) throw status(404, `Unknown game '${body.game}'`);
    const named = hasOwnDomain(game);
    if (body.subdomain !== undefined && !named) {
      throw status(400, 'subdomain: only for web games and games with SRV records');
    }

    const options = parseGameOptions(game, body.options, { name: body.name });
    const secrets = readSecrets(game, options);
    const slug = named ? await resolveSlug(body.name, body.subdomain) : null;
    return { body, game, options, secrets, slug };
  }

  /** Runs one deployment and records its stages in the job; never throws. */
  private static async run(jobId: string, plan: DeployPlan) {
    const { game, options, body } = plan;
    const image = typeof game.image === 'function' ? game.image(options) : game.image;
    try {
      if (!(await ContainerService.hasImage(image))) {
        deployJobs.update(jobId, { stage: 'pulling', message: `Pulling ${image}` });
        await ContainerService.pullImage(image, (progress) =>
          deployJobs.update(jobId, { progress })
        );
      }

      deployJobs.update(jobId, {
        stage: 'creating',
        progress: undefined,
        message: 'Creating the container',
      });
      const containerId = await serialized(async () => {
        const spec = await this.buildSpec(plan, image);
        const srv = await createSrvRecord(game, spec);
        if (srv) spec.labels[SRV_LABEL] = srv.name;
        try {
          return await ContainerService.createContainer(spec);
        } catch (error) {
          if (srv) await DnsService.deleteSrv(srv.dns, srv.name).catch(() => undefined);
          throw error;
        }
      });
      deployJobs.update(jobId, { containerId });

      if (body.startOnDeploy) {
        deployJobs.update(jobId, { stage: 'starting', message: 'Starting the container' });
        await ContainerService.startContainer(containerId);
      }
      deployJobs.update(jobId, { stage: 'done', message: undefined });
    } catch (error) {
      console.error(`Deployment of '${body.name}' failed: ${describeError(error)}`);
      deployJobs.update(jobId, { stage: 'error', message: undefined, error: describeError(error) });
    } finally {
      if (plan.slug) pendingSlugs.delete(plan.slug);
    }
  }

  /** Picks the host ports and assembles the container spec from the game definition. */
  private static async buildSpec(
    { game, options, secrets, slug, body }: DeployPlan,
    image: string
  ): Promise<ContainerModel.containerSpec> {
    const traefik = Boolean(game.http) && isTraefikActive();
    const hostPorts = await PortUtils.allocate(planPortSpecs(game, traefik));
    return buildContainerSpec({
      game,
      options,
      secrets,
      name: body.name,
      image,
      slug,
      domain: slug ? buildDomain(slug, getRootDomain()) : null,
      traefik,
      network: NetworkService.networkForServer(traefik),
      hostPorts,
    });
  }
}
