import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { openapi } from '@elysiajs/openapi';
import { backups } from './modules/backups';
import { readBackupConfig, readBackupSchedule } from './modules/backups/config';
import { BackupService } from './modules/backups/service';
import { startMinuteScheduler } from './modules/backups/scheduler';
import { container } from './modules/container';
import { games } from './modules/games';
import { servers } from './modules/servers';
import { settings } from './modules/settings';
import { system } from './modules/system';
import { health } from './modules/health';
import { auth, getAuthStartupState } from './utils/auth';

const DEFAULT_PORT = 8080;

export const app = new Elysia()
  .use(cors())
  .use(auth)
  .use(
    openapi({
      documentation: {
        info: {
          title: 'Qube API',
          version: '0.2.0',
        },
        tags: [
          {
            name: 'Container',
            description: 'APIs related to container management',
          },
          {
            name: 'Backups',
            description: 'Scheduled and manual backups of the server data, and restoring them',
          },
          {
            name: 'Health',
            description: 'Liveness and readiness checks',
          },
          {
            name: 'Games',
            description: 'Supported games and their deploy options',
          },
          {
            name: 'Servers',
            description: 'Create game servers from a game definition and follow the deployment',
          },
          {
            name: 'System',
            description: 'Capacity of the host and how much the servers reserve',
          },
        ],
      },
    })
  )
  .use(health)
  .use(games)
  .use(servers)
  .use(system)
  .use(container)
  .use(backups)
  .use(settings);

export const GET = app.fetch;
export const POST = app.fetch;
export const PUT = app.fetch;
export const DELETE = app.fetch;

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

function readBackupConfigOrExit() {
  try {
    return readBackupConfig();
  } catch (error) {
    console.error(`${(error as Error).message}. Refusing to start.`);
    process.exit(1);
  }
}

function startBackupSchedule(config: ReturnType<typeof readBackupConfig>) {
  const schedule = readBackupSchedule(config);
  if (!schedule) {
    console.log('Scheduled backups are off (QUBE_BACKUP_SCHEDULE=off).');
    return;
  }
  startMinuteScheduler(schedule, () => BackupService.createAll());
  console.log(
    `Backups to ${config.dir}: schedule '${config.schedule}', keeping the newest ${config.keep} per server.`
  );
}

function startServer() {
  const authState = getAuthStartupState(process.env);
  if (authState === 'token-required') {
    console.error('QUBE_API_TOKEN must be set when NODE_ENV=production. Refusing to start.');
    process.exit(1);
  }
  if (authState === 'open') {
    console.warn('QUBE_API_TOKEN is not set: the API is unauthenticated. Do not expose it.');
  }

  const backupConfig = readBackupConfigOrExit();
  // Uploads for restoring a backup are the largest requests; leave room for the multipart framing.
  app.listen({
    port: Number(process.env.PORT) || DEFAULT_PORT,
    maxRequestBodySize: backupConfig.maxUploadBytes + MULTIPART_OVERHEAD_BYTES,
  });
  startBackupSchedule(backupConfig);
  console.log(`Elysia is running at ${app.server?.hostname}:${app.server?.port}`);
  console.log(`API Docs available at http://localhost:${app.server?.port}/openapi`);
}

// The web app imports `app` for its types; only a direct run (bun src/index.ts) starts the server.
if (import.meta.main) startServer();
