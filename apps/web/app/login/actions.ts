'use server';

import { redirect } from 'next/navigation';
import { endSession, getClientIp, startSession } from '@/lib/auth';
import { readAuthConfig, verifyCredentials } from '@/lib/credentials';
import { sanitizeNextPath } from '@/lib/next-path';
import { createRateLimiter } from '@/lib/rate-limit';

export interface LoginState {
  error?: string;
  /** React leert das Formular nach der Action; der Benutzername bleibt so erhalten. */
  username?: string;
}

const limiter = createRateLimiter({
  maxFailures: 5,
  windowMs: 10 * 60 * 1000,
  blockMs: 5 * 60 * 1000,
});
// Obergrenze über alle Adressen, falls viele verschiedene Absender raten.
const GLOBAL_KEY = '*';
const globalLimiter = createRateLimiter({
  maxFailures: 30,
  windowMs: 10 * 60 * 1000,
  blockMs: 10 * 60 * 1000,
});

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const auth = readAuthConfig();
  if (!auth.ok) return { error: 'Der Login ist auf dem Server nicht konfiguriert.' };

  const user = String(formData.get('username') ?? '');
  const password = String(formData.get('password') ?? '');
  const ip = await getClientIp();
  const retryAfterS = Math.max(limiter.retryAfterS(ip), globalLimiter.retryAfterS(GLOBAL_KEY));
  if (retryAfterS > 0) {
    return {
      username: user,
      error: `Zu viele Fehlversuche. Bitte in ${Math.ceil(retryAfterS / 60)} Min. erneut versuchen.`,
    };
  }

  // Versuch vor der Prüfung zählen, sonst kommen parallele Anfragen alle an der Sperre vorbei.
  limiter.recordFailure(ip);
  globalLimiter.recordFailure(GLOBAL_KEY);
  if (!(await verifyCredentials(auth.config, user, password))) {
    return { username: user, error: 'Benutzername oder Passwort falsch' };
  }

  limiter.reset(ip);
  await startSession(auth.config);
  redirect(sanitizeNextPath(formData.get('next')));
}

export async function logout() {
  await endSession();
  redirect('/login');
}
