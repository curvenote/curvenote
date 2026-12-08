import { postgresRateLimitStore, type RateLimitStore } from '../../limits/rateLimitStore.server.js';

/**
 * A requests-per-second limit on one source, shared by every SCMS instance. Each request takes a
 * place in the current one-second window, counted in the store the jobs API's rate limit uses
 * (`RateLimitCounter` in Postgres). A full window means waiting for the next one, until a deadline.
 *
 * The limit protects the source (Crossref's polite pool allows about 10 single-record requests a
 * second) and so our standing with it, so it fails open: when the store can't be reached, the
 * request goes ahead, with one error line a minute per process.
 */
export type RequestLimiter = {
  /**
   * Waits for a place in a window that has room, or until `deadline`.
   * @param deadline epoch milliseconds
   * @returns true when the request may go ahead; false when the deadline came first
   */
  acquire(deadline: number): Promise<boolean>;
};

export type RequestLimiterDeps = {
  store?: RateLimitStore;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Spreads out the callers that woke for the same window, in milliseconds. */
  jitter?: () => number;
};

const MAX_JITTER_MS = 250;
let lastStoreError = 0;

export function sharedRequestLimiter(
  key: string,
  perSecond: number,
  deps: RequestLimiterDeps = {},
): RequestLimiter {
  const store = deps.store ?? postgresRateLimitStore();
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const jitter = deps.jitter ?? (() => Math.floor(Math.random() * MAX_JITTER_MS));
  return {
    async acquire(deadline) {
      for (;;) {
        const at = now();
        if (at >= deadline) return false;
        const second = Math.floor(at / 1000);
        let count: number;
        try {
          count = await store.hit(key, second, 1);
        } catch (error) {
          if (at - lastStoreError >= 60_000) {
            lastStoreError = at;
            console.error('[links] request limit store failed; allowing', {
              key,
              error: error instanceof Error ? error.name : 'unknown',
            });
          }
          return true;
        }
        if (count <= perSecond) return true;
        const wait = (second + 1) * 1000 - now() + jitter();
        if (now() + wait >= deadline) return false;
        await sleep(wait);
      }
    },
  };
}
