// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { MemoryRateLimitStore } from '../../limits/rateLimitStore.server.js';
import { sharedRequestLimiter } from './limiter.server.js';

/** A clock that only moves when the limiter sleeps. */
function fakeClock(start = 1_000_000) {
  let at = start;
  return {
    now: () => at,
    sleep: vi.fn(async (ms: number) => {
      at += ms;
    }),
  };
}

describe('sharedRequestLimiter', () => {
  it('lets the first requests of a second through, then waits for the next second', async () => {
    const clock = fakeClock(1_000_200);
    const limiter = sharedRequestLimiter('test:source', 2, {
      store: new MemoryRateLimitStore(),
      ...clock,
      jitter: () => 0,
    });
    const deadline = clock.now() + 10_000;

    await expect(limiter.acquire(deadline)).resolves.toBe(true);
    await expect(limiter.acquire(deadline)).resolves.toBe(true);
    expect(clock.sleep).not.toHaveBeenCalled();

    await expect(limiter.acquire(deadline)).resolves.toBe(true);
    // Slept to the start of the next second, and was let through there
    expect(clock.sleep).toHaveBeenCalledWith(800);
    expect(clock.now()).toBe(1_001_000);
  });

  it('gives up when the next room in a window comes after the deadline', async () => {
    const clock = fakeClock(1_000_200);
    const limiter = sharedRequestLimiter('test:source', 1, {
      store: new MemoryRateLimitStore(),
      ...clock,
      jitter: () => 0,
    });

    await expect(limiter.acquire(clock.now() + 10_000)).resolves.toBe(true);
    await expect(limiter.acquire(clock.now() + 500)).resolves.toBe(false);
    expect(clock.sleep).not.toHaveBeenCalled();
    await expect(limiter.acquire(clock.now())).resolves.toBe(false);
  });

  it('counts every caller of the same key against one limit', async () => {
    const clock = fakeClock(1_000_000);
    const store = new MemoryRateLimitStore();
    const first = sharedRequestLimiter('test:source', 1, { store, ...clock, jitter: () => 0 });
    const second = sharedRequestLimiter('test:source', 1, { store, ...clock, jitter: () => 0 });
    const other = sharedRequestLimiter('test:other', 1, { store, ...clock, jitter: () => 0 });
    const deadline = clock.now() + 500;

    await expect(first.acquire(deadline)).resolves.toBe(true);
    await expect(second.acquire(deadline)).resolves.toBe(false);
    await expect(other.acquire(deadline)).resolves.toBe(true);
  });

  it('lets the request through when the store fails, and says so once', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const limiter = sharedRequestLimiter('test:source', 1, {
      store: { hit: async () => Promise.reject(new Error('database down')) },
    });

    await expect(limiter.acquire(Date.now() + 1000)).resolves.toBe(true);
    await expect(limiter.acquire(Date.now() + 1000)).resolves.toBe(true);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});
