import { status } from 'elysia';
import { getGame } from '../../games';
import { getSecretOptionNames, parseGameOptions } from '../../games/options';
import type { AnyGame } from '../../games/types';
import { serverDomainOf, SRV_LABEL } from '../../utils/connection';
import { serverKeyOf } from '../backups/names';
import type { ContainerModel } from '../container/model';
import { ContainerService, NetworkService, docker } from '../container/service';
import { deployJobs } from '../servers/jobs';
import { BUSY_MESSAGE, tryLockServer } from '../servers/locks';
import { describeError, readSecrets } from '../servers/service';
import { buildContainerSpec, hostPortsOf } from '../servers/spec';
import { fillSecrets, readRawEnvironment, recoverSecrets } from './secrets';
import type { SettingsModel } from './model';

const REPLACED_SUFFIX = '-replaced';

interface StoredSettings {
  game: AnyGame;
  name: string;
  /** Options as stored in the label, without secrets. */
  options: Record<string, unknown>;
  secretNames: string[];
}

function parseStoredList(text: string | undefined): unknown {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readStoredSettings(
  info: Awaited<ReturnType<typeof ContainerService.inspectManaged>>
): StoredSettings {
  const labels = info.Config.Labels;
  const game = getGame(labels['qube.server.game'] ?? '');
  if (!game) throw status(404, `Unknown game '${labels['qube.server.game']}'`);
  const options = parseStoredList(labels['qube.server.options']);
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw status(
      409,
      'This server was created before its settings were stored; they cannot be changed.' satisfies ContainerModel.response
    );
  }
  const secretNames = parseStoredList(labels['qube.server.secrets']);
  return {
    game,
    name: labels['qube.server.name'] || info.Name.replace(/^\//, ''),
    options: options as Record<string, unknown>,
    secretNames: Array.isArray(secretNames) ? secretNames.map(String) : [],
  };
}

const isEmpty = (value: unknown) => value === undefined || value === null || value === '';

/** Everything the background part of a settings change needs; produced by the validation. */
interface UpdatePlan {
  oldId: string;
  originalName: string;
  key: string;
  gameId: string;
  name: string;
  spec: ContainerModel.containerSpec;
}

export class SettingsService {
  static async getOptions(containerId: string): Promise<SettingsModel.current> {
    await ContainerService.verifyDockerConnection();
    const stored = readStoredSettings(await ContainerService.inspectManaged(containerId));
    return { game: stored.game.id, name: stored.name, options: stored.options };
  }

  /**
   * Validates like POST /servers (400/409 as errors), then replaces the container in the
   * background. Returns the id of the job that reports the progress (see deployJobs); its
   * `containerId` is the new container.
   */
  static async update(
    containerId: string,
    body: SettingsModel.updateBody
  ): Promise<{ jobId: string }> {
    const plan = await this.plan(containerId, body);
    const release = tryLockServer(plan.key);
    if (!release) throw status(409, BUSY_MESSAGE);
    const job = deployJobs.create({ game: plan.gameId, name: plan.name });
    void this.run(job.id, plan).finally(release);
    return { jobId: job.id };
  }

  private static async plan(
    containerId: string,
    body: SettingsModel.updateBody
  ): Promise<UpdatePlan> {
    await ContainerService.verifyDockerConnection();
    const info = await ContainerService.inspectManaged(containerId);
    const stored = readStoredSettings(info);
    const { game } = stored;
    const labels = info.Config.Labels;

    const name = body.name?.trim() || stored.name;
    const traefik = labels['traefik.enable'] === 'true';
    const slug = labels['qube.server.slug'] || null;
    const domain = serverDomainOf(game, labels);
    const hostPorts = hostPortsOf(
      ContainerService.readPortMappings(info.HostConfig.PortBindings, game, traefik, labels)
    );

    // The current values of the secrets the user did not retype.
    const kept = stored.secretNames.filter((secret) => isEmpty(body.options[secret]));
    const current = recoverSecrets({
      game,
      options: stored.options,
      names: kept,
      ctx: { name: stored.name, slug, domain, hostPorts },
      env: readRawEnvironment(info.Config.Env ?? []),
      cmd: info.Config.Cmd ?? [],
    });

    const options = parseGameOptions(game, fillSecrets(game, body.options, current), { name });
    const image = typeof game.image === 'function' ? game.image(options) : game.image;
    const serverName = info.Name.replace(/^\//, '');
    const spec = buildContainerSpec({
      game,
      options,
      secrets: readSecrets(game, options),
      name,
      image,
      slug,
      domain,
      traefik,
      network: NetworkService.networkForServer(traefik),
      hostPorts,
      serverId: serverName.replace(/^qube-server-/, ''),
    });
    // Ports and domain stay, so does the SRV record.
    const srv = labels[SRV_LABEL];
    if (srv) spec.labels[SRV_LABEL] = srv;
    return {
      oldId: info.Id,
      originalName: serverName,
      key: serverKeyOf(serverName, info.Id),
      gameId: game.id,
      name,
      spec,
    };
  }

  /**
   * Stops the old container, creates the new one next to it, and removes the old one; never
   * throws. The caller holds the server lock until this has finished.
   */
  private static async run(jobId: string, plan: UpdatePlan) {
    const { oldId, originalName, spec } = plan;
    let wasRunning = false;
    let replacementId: string | undefined;
    let renamed = false;
    let stopped = false;

    try {
      if (!(await ContainerService.hasImage(spec.image))) {
        deployJobs.update(jobId, { stage: 'pulling', message: `Pulling ${spec.image}` });
        await ContainerService.pullImage(spec.image, (progress) =>
          deployJobs.update(jobId, { progress })
        );
      }

      deployJobs.update(jobId, {
        stage: 'stopping',
        progress: undefined,
        message: 'Stopping the current server',
        containerId: oldId,
      });
      wasRunning = (await docker.getContainer(oldId).inspect()).State.Running;
      if (wasRunning) {
        await ContainerService.stopContainer(oldId);
        stopped = true;
      }
      await ContainerService.renameContainer(oldId, `${originalName}${REPLACED_SUFFIX}`);
      renamed = true;

      deployJobs.update(jobId, { stage: 'creating', message: 'Creating the container' });
      replacementId = await ContainerService.createContainer(spec);
      deployJobs.update(jobId, { containerId: replacementId });

      if (wasRunning) {
        deployJobs.update(jobId, { stage: 'starting', message: 'Starting the container' });
        await ContainerService.startContainer(replacementId);
      }
    } catch (error) {
      console.error(`Settings change of '${plan.name}' failed: ${describeError(error)}`);
      const problems = await this.rollBack({
        oldId,
        originalName,
        replacementId,
        renamed,
        stopped,
      });
      deployJobs.update(jobId, {
        stage: 'error',
        message: undefined,
        containerId: oldId,
        error: [describeError(error), ...problems].join('; '),
      });
      return;
    }

    try {
      // Without removeData: the volume now belongs to the new container.
      await ContainerService.deleteContainer(oldId, true, false);
      deployJobs.update(jobId, { stage: 'done', message: undefined });
    } catch (error) {
      console.error(
        `Old container of '${plan.name}' could not be removed: ${describeError(error)}`
      );
      deployJobs.update(jobId, {
        stage: 'error',
        message: undefined,
        error: `The server was updated, but the old container ${originalName}${REPLACED_SUFFIX} could not be removed: ${describeError(error)}`,
      });
    }
  }

  /** Puts the old container back (name, running state); returns what could not be undone. */
  private static async rollBack(state: {
    oldId: string;
    originalName: string;
    replacementId?: string;
    renamed: boolean;
    stopped: boolean;
  }): Promise<string[]> {
    const problems: string[] = [];
    const attempt = async (what: string, step: () => Promise<unknown>) => {
      try {
        await step();
      } catch (error) {
        problems.push(`rollback: ${what} failed (${describeError(error)})`);
      }
    };

    if (state.replacementId) {
      const replacementId = state.replacementId;
      await attempt('removing the new container', () =>
        ContainerService.deleteContainer(replacementId, true, false)
      );
    }
    if (state.renamed) {
      await attempt('renaming the old container back', () =>
        ContainerService.renameContainer(state.oldId, state.originalName)
      );
    }
    if (state.stopped) {
      await attempt('restarting the old container', () =>
        ContainerService.startContainer(state.oldId)
      );
    }
    return problems;
  }
}
