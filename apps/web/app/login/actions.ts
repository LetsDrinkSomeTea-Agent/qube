'use server';

import { redirect } from 'next/navigation';
import { endSession, getClientIp, startSession } from '@/lib/auth';
import { readAuthConfig, verifyCredentials } from '@/lib/credentials';
import { sanitizeNextPath } from '@/lib/next-path';
import { createLoginQueue, LoginQueueFullError } from '@/lib/login-queue';
import { createRateLimiter } from '@/lib/rate-limit';

export interface LoginState {
  error?: string;
  /** React leert das Formular nach der Action; der Benutzername bleibt so erhalten. */
  username?: string;
}

// Sperre pro Adresse – nur wenn die Adresse verlässlich ist (QUBE_TRUST_PROXY), sonst könnte
// jeder Fremde mit Fehlversuchen den Admin aussperren.
const limiter = createRateLimiter({
  maxFailures: 5,
  windowMs: 10 * 60 * 1000,
  blockMs: 5 * 60 * 1000,
});
// Über alle Absender: Prüfungen nacheinander, ab vielen Fehlversuchen gebremst (keine Sperre).
// Bewusst klein gehalten: maxQueued × maxDelayMs ≤ 20 s Wartezeit für den Admin bei einer Flut.
// Den eigentlichen Schutz liefert das lange Passwort (mind. 12 Zeichen).
const queue = createLoginQueue({
  hotAfterFailures: 10,
  windowMs: 10 * 60 * 1000,
  failureDelayMs: 1000,
  maxDelayMs: 2000,
  maxQueued: 10,
});

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const auth = readAuthConfig();
  if (!auth.ok) return { error: 'Der Login ist auf dem Server nicht konfiguriert.' };

  const user = String(formData.get('username') ?? '');
  const password = String(formData.get('password') ?? '');
  const ip = await getClientIp();
  const retryAfterS = ip ? limiter.retryAfterS(ip) : 0;
  if (retryAfterS > 0) {
    return {
      username: user,
      error: `Zu viele Fehlversuche. Bitte in ${Math.ceil(retryAfterS / 60)} Min. erneut versuchen.`,
    };
  }

  let ok: boolean;
  try {
    // Die Warteschlange prüft nacheinander: Sperrstatus und Zählung können nicht überholt werden.
    ok = await queue.run(async () => {
      if (ip && limiter.retryAfterS(ip) > 0) return false;
      const valid = await verifyCredentials(auth.config, user, password);
      if (ip) {
        if (valid) limiter.reset(ip);
        else limiter.recordFailure(ip);
      }
      return valid;
    });
  } catch (err) {
    if (!(err instanceof LoginQueueFullError)) throw err;
    return { username: user, error: 'Gerade zu viele Anmeldeversuche. Bitte kurz warten.' };
  }
  if (!ok) return { username: user, error: 'Benutzername oder Passwort falsch' };

  await startSession(auth.config);
  redirect(sanitizeNextPath(formData.get('next')));
}

export async function logout() {
  await endSession();
  redirect('/login');
}
