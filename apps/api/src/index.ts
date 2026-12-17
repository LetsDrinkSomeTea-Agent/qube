import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { openapi } from '@elysiajs/openapi';
import { automation } from './modules/automation';
import { readAutomationDefaults } from './modules/automation/config';
import { autoStopMonitor } from './modules/automation/service';
import { backups } from './modules/backups';
import { readBackupConfig } from './modules/backups/config';
import { BackupService } from './modules/backups/service';
import { container } from './modules/container';
import { games } from './modules/games';
import { servers } from './modules/servers';
import { settings } from './modules/settings';
import { setup } from './modules/setup';
import { system } from './modules/system';
import { tunnel } from './modules/tunnel';
import { TunnelService } from './modules/tunnel/service';
import { health } from './modules/health';
import { auth, getAuthStartupState } from './utils/auth';
import { startMinuteLoop } from './utils/minute-loop';
import { getPortRange } from './utils/ports';
import { readDnsConfig, readDnsProvider } from './utils/dns';
import { readTunnelConfig } from './utils/tunnel';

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
            name: 'Automation',
            description: 'Per-server backup schedule, retention and automatic stop when idle',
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
          {
            name: 'Setup',
            description: 'Onboarding: status of the setup steps and how players reach the servers',
          },
          {
            name: 'Tunnel',
            description: 'Connection to a VPS so players need no port forwarding at home',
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
  .use(automation)
  .use(settings)
  .use(tunnel)
  .use(setup);

export const GET = app.fetch;
export const POST = app.fetch;
export const PUT = app.fetch;
export const DELETE = app.fetch;

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024;

/**
 * The backup settings and the automation defaults; a bad environment value stops the start.
 * Port range, tunnel and DNS target come from the saved tunnel (see TunnelService.load), so that
 * has to be loaded first.
 */
function readConfigOrExit() {
  try {
    return {
      backup: readBackupConfig(),
      automation: readAutomationDefaults(),
      portRange: getPortRange(),
      tunnel: readTunnelConfig(),
      dns: readDnsConfig(),
      dnsProvider: readDnsProvider(),
    };
  } catch (error) {
    console.error(`${(error as Error).message}. Refusing to start.`);
    process.exit(1);
  }
}

function startAutomation({ backup, automation: defaults }: ReturnType<typeof readConfigOrExit>) {
  startMinuteLoop('Scheduled backups', (minutes) => BackupService.createDue(minutes));
  startMinuteLoop('Auto-stop check', () => autoStopMonitor.check());
  console.log(
    `Backups to ${backup.dir}: default schedule ${backup.schedule ? `'${backup.schedule}'` : 'off'}, keeping the newest ${backup.keep} per server (changeable per server).`
  );
  const idleMinutes = defaults.autoStop.idleMinutes;
  console.log(
    `Auto-stop of idle servers: ${idleMinutes === null ? 'off by default' : `default ${idleMinutes} minutes`} (changeable per server).`
  );
}

async function startServer() {
  const authState = getAuthStartupState(process.env);
  if (authState === 'token-required') {
    console.error('QUBE_API_TOKEN must be set when NODE_ENV=production. Refusing to start.');
    process.exit(1);
  }
  if (authState === 'open') {
    console.warn('QUBE_API_TOKEN is not set: the API is unauthenticated. Do not expose it.');
  }

  await TunnelService.load();
  const config = readConfigOrExit();
  // Uploads for restoring a backup are the largest requests; leave room for the multipart framing.
  app.listen({
    port: Number(process.env.PORT) || DEFAULT_PORT,
    maxRequestBodySize: config.backup.maxUploadBytes + MULTIPART_OVERHEAD_BYTES,
  });
  startAutomation(config);
  if (config.portRange) {
    console.log(`Host ports for new servers: ${config.portRange.from}-${config.portRange.to}.`);
  }
  if (config.dns) {
    console.log(
      `SRV records in zone ${config.dns.zone} (${config.dns.provider}) -> ${config.dns.target}.`
    );
  } else if (config.dnsProvider) {
    console.log('DNS automation is on, SRV records stay off until the game host is a host name.');
  }
  if (config.tunnel) {
    console.log(
      `Tunnel on: game servers join '${config.tunnel.network}' (${config.tunnel.subnet}), web games behind Traefik stay.`
    );
  }
  // Container errors are logged and shown in the tunnel status; they must not stop the API.
  void TunnelService.reconcile();
  console.log(`Elysia is running at ${app.server?.hostname}:${app.server?.port}`);
  console.log(`API Docs available at http://localhost:${app.server?.port}/openapi`);
}

// The web app imports `app` for its types; only a direct run (bun src/index.ts) starts the server.
if (import.meta.main) void startServer();
