import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { app } from '../../index';
import { auth, getAuthStartupState } from '.';

const originalToken = process.env.QUBE_API_TOKEN;

const testApp = new Elysia()
  .use(auth)
  .get('/health', () => ({ status: 'ok' }))
  .get('/openapi', () => 'docs')
  .get('/openapi/json', () => 'spec')
  .get('/ping', () => 'pong')
  .use(new Elysia({ prefix: '/module' }).get('/secret', () => 'secret'));

function get(path: string, authorization?: string) {
  const headers = authorization ? { authorization } : undefined;
  return testApp.handle(new Request(`http://localhost${path}`, { headers }));
}

beforeEach(() => {
  process.env.QUBE_API_TOKEN = 'test-token';
});

afterEach(() => {
  if (originalToken === undefined) delete process.env.QUBE_API_TOKEN;
  else process.env.QUBE_API_TOKEN = originalToken;
});

describe('auth plugin', () => {
  test('rejects requests without Authorization header', async () => {
    const res = await get('/ping');
    expect(res.status).toBe(401);
    expect(await res.text()).toBe('Unauthorized');
  });

  test('rejects a wrong token, a wrong length token and a wrong scheme', async () => {
    expect((await get('/ping', 'Bearer wrong-token')).status).toBe(401);
    expect((await get('/ping', 'Bearer x')).status).toBe(401);
    expect((await get('/ping', 'Basic test-token')).status).toBe(401);
  });

  test('accepts the correct token', async () => {
    const res = await get('/ping', 'Bearer test-token');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('pong');
  });

  test('protects routes of prefixed modules', async () => {
    expect((await get('/module/secret')).status).toBe(401);
    expect((await get('/module/secret', 'Bearer test-token')).status).toBe(200);
  });

  test('keeps /health and the OpenAPI docs public', async () => {
    expect((await get('/health')).status).toBe(200);
    expect((await get('/openapi')).status).toBe(200);
    expect((await get('/openapi/json')).status).toBe(200);
  });

  test('allows everything when no token is configured', async () => {
    delete process.env.QUBE_API_TOKEN;
    expect((await get('/ping')).status).toBe(200);
  });
});

describe('auth on the real app', () => {
  const request = (path: string, authorization?: string) =>
    app.handle(
      new Request(`http://localhost${path}`, {
        headers: authorization ? { authorization } : undefined,
      })
    );

  test('protects the container routes and keeps health and docs public', async () => {
    expect((await request('/container/list')).status).toBe(401);
    expect((await request('/container/abc/backup')).status).toBe(401);
    expect((await request('/health')).status).toBe(200);
    expect(await (await request('/health')).json()).toEqual({ status: 'ok' });
    expect((await request('/openapi/json')).status).toBe(200);
  });
});

describe('getAuthStartupState', () => {
  test('is protected with a token', () => {
    expect(getAuthStartupState({ QUBE_API_TOKEN: 't', NODE_ENV: 'production' })).toBe('protected');
  });

  test('requires a token in production', () => {
    expect(getAuthStartupState({ NODE_ENV: 'production' })).toBe('token-required');
  });

  test('is open without token outside production', () => {
    expect(getAuthStartupState({})).toBe('open');
    expect(getAuthStartupState({ NODE_ENV: 'development' })).toBe('open');
  });
});
