// Session-Zugriff für Server-Code (Server Components, Actions, Route Handler).
// Der Proxy allein reicht nicht: jeder Code, der die API anspricht, prüft selbst.

import { trustProxy } from '@/lib/trust-proxy';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getBasePath } from './config';
import { type AuthConfig, readAuthConfig } from './credentials';
import {
  SESSION_COOKIE,
  SESSION_TTL_S,
  type SessionPayload,
  createSessionToken,
  verifySessionToken,
} from './session';

const cookiePath = () => getBasePath() || '/';

export async function getSession(): Promise<SessionPayload | null> {
  // cookies() zuerst: macht jede Seite mit Navbar dynamisch, auch wenn der Login nicht konfiguriert ist
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const auth = readAuthConfig();
  if (!auth.ok) return null;
  return verifySessionToken(token, auth.config.sessionSecret);
}

export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) redirect('/login');
  return session;
}

export async function startSession({ user, sessionSecret }: AuthConfig) {
  const forwardedProto = (await headers()).get('x-forwarded-proto')?.split(',')[0].trim();
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(user, sessionSecret), {
    httpOnly: true,
    sameSite: 'lax',
    secure: forwardedProto === 'https',
    maxAge: SESSION_TTL_S,
    path: cookiePath(),
  });
}

export async function endSession() {
  (await cookies()).delete({ name: SESSION_COOKIE, path: cookiePath() });
}

/**
 * Client-Adresse für das Login-Limit. Ohne vertrauenswürdigen Proxy (QUBE_TRUST_PROXY) ist sie
 * nicht verlässlich ermittelbar → null (dann keine Sperre pro Adresse).
 */
export async function getClientIp(): Promise<string | null> {
  if (!trustProxy()) return null;
  const requestHeaders = await headers();
  // Der eigene Proxy hängt seine Sicht hinten an; vordere Einträge kann der Client fälschen.
  const forwarded = requestHeaders.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return requestHeaders.get('x-real-ip') || forwarded || null;
}
