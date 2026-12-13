import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { openapi } from '@elysiajs/openapi';
import { container } from './modules/container';
import { games } from './modules/games';
import { servers } from './modules/servers';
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
  .use(container);

export const GET = app.fetch;
export const POST = app.fetch;
export const PUT = app.fetch;
export const DELETE = app.fetch;

function startServer() {
  const authState = getAuthStartupState(process.env);
  if (authState === 'token-required') {
    console.error('QUBE_API_TOKEN must be set when NODE_ENV=production. Refusing to start.');
    process.exit(1);
  }
  if (authState === 'open') {
    console.warn('QUBE_API_TOKEN is not set: the API is unauthenticated. Do not expose it.');
  }

  app.listen(Number(process.env.PORT) || DEFAULT_PORT);
  console.log(`Elysia is running at ${app.server?.hostname}:${app.server?.port}`);
  console.log(`API Docs available at http://localhost:${app.server?.port}/openapi`);
}

// The web app imports `app` for its types; only a direct run (bun src/index.ts) starts the server.
if (import.meta.main) startServer();
