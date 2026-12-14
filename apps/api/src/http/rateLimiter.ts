import type { Clock } from '../clock';

export interface RateLimiter {
  /**
   * Records one call for the key and returns 0, or, when the key has used up its calls in the
   * rolling window, records nothing and returns the whole seconds until the next call is allowed.
   */
  hit(key: string): number;
}

/** In-memory limit of `max` calls per key in a rolling window of `windowMs`. One per app instance. */
export function createRateLimiter(clock: Clock, max: number, windowMs: number): RateLimiter {
  const calls = new Map<string, number[]>();
  return {
    hit(key) {
      const now = clock.now().getTime();
      const recent = (calls.get(key) ?? []).filter((at) => at > now - windowMs);
      if (recent.length >= max) {
        calls.set(key, recent);
        return Math.ceil((recent[0] + windowMs - now) / 1000);
      }
      recent.push(now);
      calls.set(key, recent);
      return 0;
    },
  };
}
