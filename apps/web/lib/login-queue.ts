// Login-Prüfungen laufen nacheinander. Bei vielen Fehlversuchen (über alle Absender) wird jeder
// Fehlversuch verzögert, statt den Login zu sperren: so bleibt Raten langsam, der Admin kommt
// mit dem richtigen Passwort trotzdem hinein. Begrenzte Warteschlange gegen Speicherwachstum.

export interface LoginQueueOptions {
  /** Fehlversuche im Fenster, ab denen gebremst wird. */
  hotAfterFailures: number;
  windowMs: number;
  /** Wartezeit nach einem Fehlversuch, solange gebremst wird. */
  failureDelayMs: number;
  maxQueued: number;
}

export class LoginQueueFullError extends Error {}

export function createLoginQueue(
  { hotAfterFailures, windowMs, failureDelayMs, maxQueued }: LoginQueueOptions,
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
) {
  let tail: Promise<unknown> = Promise.resolve();
  let queued = 0;
  let failures: number[] = [];

  const isHot = (now: number) => {
    failures = failures.filter((t) => now - t < windowMs);
    return failures.length >= hotAfterFailures;
  };

  return {
    /** Führt check exklusiv aus; check liefert true bei Erfolg. */
    run(check: () => Promise<boolean>): Promise<boolean> {
      if (queued >= maxQueued) return Promise.reject(new LoginQueueFullError());
      queued++;
      const result = tail.then(async () => {
        const ok = await check();
        if (!ok) {
          failures.push(Date.now());
          if (isHot(Date.now())) await sleep(failureDelayMs);
        }
        return ok;
      });
      tail = result.catch(() => undefined).finally(() => queued--);
      return result;
    },
  };
}
