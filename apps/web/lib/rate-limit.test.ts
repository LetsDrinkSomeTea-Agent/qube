import { describe, expect, test } from 'bun:test';
import { createRateLimiter } from './rate-limit';

const options = { maxFailures: 5, windowMs: 10 * 60_000, blockMs: 5 * 60_000 };

describe('rate limiter', () => {
  test('sperrt nach maxFailures Fehlversuchen', () => {
    const limiter = createRateLimiter(options);
    for (let i = 0; i < 4; i++) limiter.recordFailure('ip', 0);
    expect(limiter.retryAfterS('ip', 0)).toBe(0);
    limiter.recordFailure('ip', 0);
    expect(limiter.retryAfterS('ip', 1000)).toBe(299);
  });

  test('Sperre läuft ab, danach beginnt die Zählung neu', () => {
    const limiter = createRateLimiter(options);
    for (let i = 0; i < 5; i++) limiter.recordFailure('ip', 0);
    const afterBlock = options.blockMs + 1;
    expect(limiter.retryAfterS('ip', afterBlock)).toBe(0);
    limiter.recordFailure('ip', afterBlock);
    expect(limiter.retryAfterS('ip', afterBlock)).toBe(0);
  });

  test('Fehlversuche außerhalb des Fensters zählen nicht', () => {
    const limiter = createRateLimiter(options);
    for (let i = 0; i < 4; i++) limiter.recordFailure('ip', 0);
    limiter.recordFailure('ip', options.windowMs + 1);
    expect(limiter.retryAfterS('ip', options.windowMs + 1)).toBe(0);
  });

  test('Adressen werden getrennt gezählt, reset hebt die Sperre auf', () => {
    const limiter = createRateLimiter(options);
    for (let i = 0; i < 5; i++) limiter.recordFailure('a', 0);
    expect(limiter.retryAfterS('a', 0)).toBeGreaterThan(0);
    expect(limiter.retryAfterS('b', 0)).toBe(0);
    limiter.reset('a');
    expect(limiter.retryAfterS('a', 0)).toBe(0);
  });
});
