import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import { status } from 'elysia';
import { getGame } from '../../games';
import { slugify } from '../../utils/slug';
import { AutomationService } from '../automation/service';
import { ContainerModel } from '../container/model';
import { ContainerService, docker } from '../container/service';
import { isServerLocked, withServerLock } from '../servers/locks';
import { describeError } from '../servers/service';
import { readBackupConfig } from './config';
import { isBackupId, toBackupTarget } from './names';
import type { BackupKind, BackupTarget } from './names';
import { selectDue } from './scheduler';
import { InvalidArchive, checkArchive, isGzip, planRestore, repackArchive } from './restore';
import type { RestorePlan } from './restore';
import {
  deleteBackup,
  findBackupFile,
  listBackups,
  pruneBackups,
  pruneOldPreRestoreBackups,
  writeBackup,
} from './store';
import type { BackupEntry } from './store';

const UPLOAD_EXTENSIONS = ['.tar', '.tar.gz', '.tgz'];

/** Gzip-compressed copy of a stream; errors of the source reach the consumer. */
function gzipped(source: Readable): Readable {
  const gzip = createGzip();
  source.on('error', (error) => gzip.destroy(error));
  return source.pipe(gzip);
}

function assertValidId(backupId: string) {
  if (!isBackupId(backupId)) throw status(400, `'${backupId}' is not a backup id`);
}

export class BackupService {
  /** The server behind a container id; 404 when it has no persistent data. */
  private static async targetOf(containerId: string): Promise<BackupTarget> {
    await ContainerService.verifyDockerConnection();
    const info = await ContainerService.inspectManaged(containerId);
    const target = toBackupTarget({
      id: info.Id,
      containerName: info.Name,
      labels: info.Config.Labels,
      running: info.State.Running,
    });
    if (!target) {
      throw status(
        404,
        `Container with ID ${containerId} has no persistent data.` satisfies ContainerModel.response
      );
    }
    return target;
  }

  static async list(containerId: string): Promise<BackupEntry[]> {
    const target = await this.targetOf(containerId);
    return listBackups(readBackupConfig().dir, target.key);
  }

  /** Backs the server up now (synchronously) and applies the retention. */
  static async create(containerId: string): Promise<BackupEntry> {
    return this.backUp(await this.targetOf(containerId));
  }

  /**
   * Backs up the servers whose own schedule matches one of the minutes, each at most once, one
   * after the other; a failing server does not stop the rest.
   */
  static async createDue(minutes: Date[]): Promise<void> {
    const targets = await this.listTargets();
    const scheduled = [];
    for (const target of targets) {
      try {
        const { schedule } = (await AutomationService.effective(target.key)).backup;
        scheduled.push({ target, schedule });
      } catch (error) {
        console.error(`Schedule of '${target.name}' cannot be read: ${describeError(error)}`);
      }
    }
    for (const { target } of selectDue(scheduled, minutes)) {
      if (isServerLocked(target.key)) {
        console.warn(`Backup of '${target.name}' skipped: another operation is running on it.`);
        continue;
      }
      try {
        await this.backUp(target);
      } catch (error) {
        console.error(`Backup of '${target.name}' failed: ${describeError(error)}`);
      }
    }
  }

  /** Every server that has data, once (a settings change leaves two containers for a moment). */
  private static async listTargets(): Promise<BackupTarget[]> {
    const containers = await docker.listContainers({
      all: true,
      filters: { label: ['qube.server'] },
    });
    const targets = new Map<string, BackupTarget>();
    for (const container of containers) {
      const target = toBackupTarget({
        id: container.Id,
        containerName: container.Names[0] ?? container.Id,
        labels: container.Labels,
        running: container.State === 'running',
      });
      if (target && !targets.has(target.key)) targets.set(target.key, target);
    }
    return [...targets.values()];
  }

  private static backUp(target: BackupTarget): Promise<BackupEntry> {
    return withServerLock(target.key, async () => {
      const { dir } = readBackupConfig();
      const { keep } = (await AutomationService.effective(target.key)).backup;
      const hooks = target.running ? getGame(target.game)?.backup : undefined;

      await this.runConsoleCommands(target, hooks?.before);
      try {
        const entry = await this.snapshot(target, 'backup');
        const removed = await pruneBackups(dir, target.key, keep);
        console.info(
          `Backup ${entry.id} of '${target.name}' written (${entry.sizeBytes} bytes), removed ${removed.length} old`
        );
        return entry;
      } finally {
        await this.runConsoleCommands(target, hooks?.after);
      }
    });
  }

  /** Writes the current data of the server as a new backup file (no retention applied). */
  private static async snapshot(target: BackupTarget, kind: BackupKind): Promise<BackupEntry> {
    const { archive } = await ContainerService.openDataArchive(target.containerId);
    return writeBackup(readBackupConfig().dir, target, gzipped(archive), new Date(), kind);
  }

  /** Console inputs around a backup (see GameDefinition.backup); a failure is logged, never fatal. */
  private static async runConsoleCommands(target: BackupTarget, inputs: string[] = []) {
    for (const input of inputs) {
      try {
        const { exitCode, result } = await ContainerService.runConsoleCommand(
          target.containerId,
          input
        );
        if (exitCode)
          console.warn(`'${input}' on '${target.name}' exited with ${exitCode}: ${result.trim()}`);
      } catch (error) {
        console.warn(`'${input}' on '${target.name}' failed: ${describeError(error)}`);
      }
    }
  }

  /** Path and download name of a stored backup; 404 when it does not exist. */
  static async locate(containerId: string, backupId: string) {
    assertValidId(backupId);
    const target = await this.targetOf(containerId);
    const path = await findBackupFile(readBackupConfig().dir, target.key, backupId);
    if (!path) throw status(404, `Backup ${backupId} not found.`);
    return { path, fileName: `${slugify(target.name)}-${backupId}` };
  }

  static async remove(containerId: string, backupId: string): Promise<string> {
    assertValidId(backupId);
    const target = await this.targetOf(containerId);
    if (!(await deleteBackup(readBackupConfig().dir, target.key, backupId))) {
      throw status(404, `Backup ${backupId} not found.`);
    }
    return backupId;
  }

  /**
   * Replaces the data of a stopped server by the contents of a stored backup or an uploaded
   * archive. Everything runs under the server lock. The archive is validated completely before
   * anything is deleted; then a safety backup of the current data is written (`pre-restore-…`,
   * only the newest is kept) and put back if the restore fails half-way.
   */
  static async restore(containerId: string, source: { backupId: string } | { file: File }) {
    const { key } = await this.targetOf(containerId);
    await withServerLock(key, async () => {
      // The state may have changed while waiting for the lock (e.g. the server was started).
      const target = await this.targetOf(containerId);
      if (target.running) {
        throw status(
          409,
          'Stop the server before restoring a backup.' satisfies ContainerModel.response
        );
      }
      const plan = planRestore(target.dataPath);
      const archive = await this.openRestoreSource(target, source);
      try {
        await this.validate(archive, plan);
        const safety = await this.snapshot(target, 'pre-restore');
        await this.replaceData(target, plan, archive, safety);
        await pruneOldPreRestoreBackups(readBackupConfig().dir, target.key);
        console.info(
          `Restored '${target.name}' from ${'backupId' in source ? source.backupId : 'an upload'} (previous data: ${safety.id})`
        );
      } finally {
        await archive.close();
      }
    });
    return containerId;
  }

  private static async validate(archive: RestoreSource, plan: RestorePlan) {
    try {
      await checkArchive(archive.open(), { root: plan.root, gzip: archive.gzip });
    } catch (error) {
      if (error instanceof InvalidArchive) throw status(400, `Invalid archive: ${error.message}`);
      throw error;
    }
  }

  /** Empties the data folder and extracts the archive; on failure the safety backup is put back. */
  private static async replaceData(
    target: BackupTarget,
    plan: RestorePlan,
    archive: RestoreSource,
    safety: BackupEntry
  ) {
    try {
      await this.putData(
        target,
        plan,
        repackArchive(archive.open(), { root: plan.root, gzip: archive.gzip })
      );
    } catch (error) {
      console.error(`Restore of '${target.name}' failed: ${describeError(error)}`);
      const reason = `Restore failed (${describeError(error)}).`;
      try {
        const path = await findBackupFile(readBackupConfig().dir, target.key, safety.id);
        if (!path) throw new Error(`${safety.id} is missing`);
        await this.putData(
          target,
          plan,
          repackArchive(createReadStream(path), { root: plan.root, gzip: true })
        );
      } catch (rollbackError) {
        throw status(
          500,
          `${reason} Putting the previous data back failed as well (${describeError(rollbackError)}); it is still in the backup ${safety.id}.`
        );
      }
      throw status(
        500,
        `${reason} The previous data was put back from the safety backup ${safety.id}.`
      );
    }
  }

  private static async putData(target: BackupTarget, plan: RestorePlan, archive: Readable) {
    await ContainerService.clearDataDirectory(target.containerId, target.dataPath);
    await ContainerService.extractArchive(target.containerId, archive, plan.parent);
  }

  private static async openRestoreSource(
    target: BackupTarget,
    source: { backupId: string } | { file: File }
  ): Promise<RestoreSource> {
    if ('backupId' in source) {
      assertValidId(source.backupId);
      const path = await findBackupFile(readBackupConfig().dir, target.key, source.backupId);
      if (!path) throw status(404, `Backup ${source.backupId} not found.`);
      // An open file stays readable even if the backup is deleted meanwhile (e.g. replaced by
      // the safety backup of the same minute).
      const handle = await open(path);
      return {
        open: () => handle.createReadStream({ start: 0, autoClose: false }),
        gzip: true,
        close: () => handle.close(),
      };
    }

    const { file } = source;
    const { maxUploadBytes } = readBackupConfig();
    if (file.size > maxUploadBytes) {
      throw status(413, `The file is larger than ${maxUploadBytes / 1024 / 1024} MB.`);
    }
    if (!UPLOAD_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension))) {
      throw status(400, `Only ${UPLOAD_EXTENSIONS.join(', ')} files can be restored.`);
    }
    return {
      open: () =>
        Readable.fromWeb(file.stream() as unknown as Parameters<typeof Readable.fromWeb>[0]),
      gzip: isGzip(await readFirstBytes(file)),
      close: async () => undefined,
    };
  }
}

/** Where a restore reads from; `open` can be called repeatedly (validation, then extraction). */
interface RestoreSource {
  open: () => Readable;
  gzip: boolean;
  close: () => Promise<void>;
}

/** The start of the first chunk, enough to see the gzip magic bytes without reading the file. */
async function readFirstBytes(file: File): Promise<Uint8Array> {
  const reader = file.stream().getReader();
  try {
    return (await reader.read()).value ?? new Uint8Array();
  } finally {
    await reader.cancel();
  }
}
