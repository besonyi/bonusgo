import type { Clock } from '../clock';

const MAX_PHONE_LOOKUPS = 30;
const WINDOW_MS = 60 * 60 * 1000;

export interface LookupLimiter {
  /**
   * Records one call for the key and returns 0, or, when the key has used up its calls in the
   * rolling window, records nothing and returns the whole seconds until the next call is allowed.
   */
  hit(key: string): number;
}

/** In-memory rolling-hour limit on phone lookups, per staff member. One per app instance. */
export function createLookupLimiter(clock: Clock): LookupLimiter {
  const calls = new Map<string, number[]>();
  return {
    hit(key) {
      const now = clock.now().getTime();
      const recent = (calls.get(key) ?? []).filter((at) => at > now - WINDOW_MS);
      if (recent.length >= MAX_PHONE_LOOKUPS) {
        calls.set(key, recent);
        return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
      }
      recent.push(now);
      calls.set(key, recent);
      return 0;
    },
  };
}
