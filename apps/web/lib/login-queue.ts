// Login-Prüfungen laufen nacheinander. Bei vielen Fehlversuchen (über alle Absender) wird jeder
// Fehlversuch verzögert, statt den Login zu sperren: so bleibt Raten langsam, der Admin kommt
// mit dem richtigen Passwort trotzdem hinein. Begrenzte Warteschlange gegen Speicherwachstum.

export interface LoginQueueOptions {
  /** Fehlversuche im Fenster, ab denen gebremst wird. */
  hotAfterFailures: number;
  windowMs: number;
  /** Wartezeit nach einem Fehlversuch ab der Schwelle; verdoppelt sich alle `hotAfterFailures` Fehlversuche. */
  failureDelayMs: number;
  maxDelayMs: number;
  maxQueued: number;
}

export class LoginQueueFullError extends Error {}

export function createLoginQueue(
  { hotAfterFailures, windowMs, failureDelayMs, maxDelayMs, maxQueued }: LoginQueueOptions,
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
) {
  let tail: Promise<unknown> = Promise.resolve();
  let queued = 0;
  let failures: number[] = [];

  /** Bremse wächst mit den Fehlversuchen im Fenster: 0, dann failureDelayMs, ×2 je weitere Schwelle. */
  const delayFor = (now: number) => {
    failures = failures.filter((t) => now - t < windowMs);
    if (failures.length < hotAfterFailures) return 0;
    const steps = Math.floor(failures.length / hotAfterFailures) - 1;
    return Math.min(failureDelayMs * 2 ** steps, maxDelayMs);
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
          const delay = delayFor(Date.now());
          if (delay > 0) await sleep(delay);
        }
        return ok;
      });
      tail = result.catch(() => undefined).finally(() => queued--);
      return result;
    },
  };
}
