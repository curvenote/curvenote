/**
 * One TLS check per pool per ten seconds, in this server instance.
 *
 * `checkDatabaseTls` takes a connection out of the pool the app itself uses, which holds at most
 * five on a serverless instance and waits 30 seconds for one. Without this, a reloaded page, or an
 * admin watching the screen, would hold a connection each time. Concurrent callers share the one
 * in-flight promise, and a failure is kept for the same short time so a database that refuses
 * connections is not retried on every request.
 */
import { checkDatabaseTls, DEFAULT_POOL_NAME, type DatabaseTlsCheck } from '@curvenote/scms-db';

/** Short enough that a reload after reading the page re-runs the check. */
export const DATABASE_TLS_CACHE_MS = 10_000;

/** `settledAt` is unset while the check runs: a slow connect is shared however long it takes. */
type CachedCheck = { settledAt?: number; check: Promise<DatabaseTlsCheck> };

const cache = new Map<string, CachedCheck>();

export function checkDatabaseTlsCached({
  name = DEFAULT_POOL_NAME,
  now = Date.now,
}: {
  name?: string;
  /** Injected by the tests; the clock is the only thing this needs from outside. */
  now?: () => number;
} = {}): Promise<DatabaseTlsCheck> {
  const cached = cache.get(name);
  if (
    cached &&
    (cached.settledAt === undefined || now() - cached.settledAt < DATABASE_TLS_CACHE_MS)
  ) {
    return cached.check;
  }
  // Cached before it settles, so callers that arrive while it runs wait on the same connection,
  // and the TTL counts from when it settled, so a connect slower than the TTL is never doubled
  const entry: CachedCheck = {
    check: checkDatabaseTls(name).finally(() => {
      entry.settledAt = now();
    }),
  };
  cache.set(name, entry);
  return entry.check;
}
