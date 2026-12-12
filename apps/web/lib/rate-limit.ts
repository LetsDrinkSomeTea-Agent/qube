// Fehlversuch-Limit im Speicher (pro Prozess). shortcut: bei mehreren Instanzen
// zählt jede für sich; dann in gemeinsamen Speicher (Redis o. ä.) auslagern.

export interface RateLimitOptions {
  maxFailures: number;
  windowMs: number;
  blockMs: number;
}

interface Entry {
  failures: number;
  windowStart: number;
  blockedUntil: number;
}

const MAX_ENTRIES = 10_000;

export function createRateLimiter({ maxFailures, windowMs, blockMs }: RateLimitOptions) {
  const entries = new Map<string, Entry>();

  const prune = (now: number) => {
    for (const [key, entry] of entries) {
      if (entry.blockedUntil <= now && now - entry.windowStart > windowMs) entries.delete(key);
    }
  };

  return {
    /** Sekunden bis zur nächsten erlaubten Anmeldung, 0 wenn frei. */
    retryAfterS(key: string, now = Date.now()): number {
      const blockedUntil = entries.get(key)?.blockedUntil ?? 0;
      return blockedUntil > now ? Math.ceil((blockedUntil - now) / 1000) : 0;
    },

    recordFailure(key: string, now = Date.now()) {
      prune(now);
      let entry = entries.get(key);
      const blockExpired =
        entry !== undefined && entry.blockedUntil > 0 && entry.blockedUntil <= now;
      if (!entry || blockExpired || now - entry.windowStart > windowMs) {
        entry = { failures: 0, windowStart: now, blockedUntil: 0 };
        entries.delete(key);
        // Speicher begrenzen: ältesten Eintrag (Einfügereihenfolge) verwerfen.
        if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value!);
        entries.set(key, entry);
      }
      entry.failures++;
      if (entry.failures >= maxFailures) entry.blockedUntil = now + blockMs;
    },

    reset(key: string) {
      entries.delete(key);
    },
  };
}
