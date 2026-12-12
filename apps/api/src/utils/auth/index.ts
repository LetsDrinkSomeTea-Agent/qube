import { timingSafeEqual } from 'node:crypto';
import { Elysia } from 'elysia';

const PUBLIC_PATHS = ['/health', '/openapi'];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function tokensMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function extractBearerToken(request: Request): string | null {
  const match = /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '');
  return match ? match[1]! : null;
}

export type AuthStartupState = 'protected' | 'open' | 'token-required';

export function getAuthStartupState(env: Record<string, string | undefined>): AuthStartupState {
  if (env.QUBE_API_TOKEN) return 'protected';
  return env.NODE_ENV === 'production' ? 'token-required' : 'open';
}

/**
 * Requires `Authorization: Bearer <QUBE_API_TOKEN>` on every route except the health check and
 * the OpenAPI docs. Without a configured token everything is allowed (see getAuthStartupState).
 * The token is read per request; onRequest runs before routing, so it covers all modules.
 */
export const auth = new Elysia({ name: 'qube-auth' }).onRequest(({ request }) => {
  const expected = process.env.QUBE_API_TOKEN;
  if (!expected || request.method === 'OPTIONS') return;
  if (isPublicPath(new URL(request.url).pathname)) return;

  const provided = extractBearerToken(request);
  if (provided && tokensMatch(provided, expected)) return;

  return new Response('Unauthorized', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Bearer' },
  });
});
