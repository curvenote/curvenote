/* eslint-disable import/no-extraneous-dependencies */
/**
 * The cache in front of `checkDatabaseTls`. Every call it lets through takes a connection out of
 * the app's own pool, so what is counted here is how many of them reach `@curvenote/scms-db`.
 *
 * Each test uses a pool name of its own, because the cache is a module-level map that outlives a
 * single test, and its own clock, so nothing waits on real time.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsDb from '@curvenote/scms-db';

const connect = vi.hoisted(() => vi.fn());

vi.mock('@curvenote/scms-db', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsDb>()),
  // Stands in for `pool.connect()`: one call is one connection held
  checkDatabaseTls: vi.fn(async (name: string) => {
    connect(name);
    return { ok: true as const, socket: { encrypted: true, verified: true } };
  }),
}));

const { DATABASE_TLS_CACHE_MS, checkDatabaseTlsCached } =
  await import('./databaseTlsCheck.server.js');

/** A clock the test moves on its own. */
function clock(start = 1_000) {
  let time = start;
  return { now: () => time, advance: (ms: number) => (time += ms) };
}

beforeEach(() => {
  connect.mockClear();
});

describe('checkDatabaseTlsCached', () => {
  it('coalesces concurrent calls into one connection', async () => {
    const { now } = clock();
    const [first, second] = await Promise.all([
      checkDatabaseTlsCached({ name: 'concurrent', now }),
      checkDatabaseTlsCached({ name: 'concurrent', now }),
    ]);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  it('answers from the cache within the TTL, and checks again after it', async () => {
    const { now, advance } = clock();
    await checkDatabaseTlsCached({ name: 'ttl', now });
    advance(DATABASE_TLS_CACHE_MS - 1);
    await checkDatabaseTlsCached({ name: 'ttl', now });
    expect(connect).toHaveBeenCalledTimes(1);

    advance(1);
    await checkDatabaseTlsCached({ name: 'ttl', now });
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('shares a check that runs longer than the TTL, and counts the TTL from when it settled', async () => {
    const { checkDatabaseTls } = await import('@curvenote/scms-db');
    let finish: (() => void) | undefined;
    vi.mocked(checkDatabaseTls).mockImplementationOnce((name?: string) => {
      connect(name);
      return new Promise((resolve) => {
        finish = () => resolve({ ok: true as const, socket: { encrypted: true, verified: true } });
      });
    });
    const { now, advance } = clock();
    const first = checkDatabaseTlsCached({ name: 'slow', now });
    // A connect waiting on the pool's 30 s timeout, well past the TTL
    advance(DATABASE_TLS_CACHE_MS * 3);
    const second = checkDatabaseTlsCached({ name: 'slow', now });
    expect(connect).toHaveBeenCalledTimes(1);

    finish?.();
    expect(await second).toBe(await first);
    advance(DATABASE_TLS_CACHE_MS - 1);
    await checkDatabaseTlsCached({ name: 'slow', now });
    expect(connect).toHaveBeenCalledTimes(1);

    advance(1);
    await checkDatabaseTlsCached({ name: 'slow', now });
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('keeps a failure for the same short time, rather than retrying on every request', async () => {
    const { checkDatabaseTls } = await import('@curvenote/scms-db');
    vi.mocked(checkDatabaseTls).mockImplementation(async (name?: string) => {
      connect(name);
      return { ok: false as const, error: 'ECONNREFUSED' };
    });
    const { now, advance } = clock();
    expect(await checkDatabaseTlsCached({ name: 'failure', now })).toMatchObject({ ok: false });
    advance(DATABASE_TLS_CACHE_MS - 1);
    expect(await checkDatabaseTlsCached({ name: 'failure', now })).toMatchObject({ ok: false });
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('caches each pool on its own', async () => {
    const { now } = clock();
    await checkDatabaseTlsCached({ name: 'pool-a', now });
    await checkDatabaseTlsCached({ name: 'pool-b', now });
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connect).toHaveBeenCalledWith('pool-a');
    expect(connect).toHaveBeenCalledWith('pool-b');
  });
});
