/**
 * The test process's clock, moved: `Date` only (timers stay real, so polling and the database
 * driver are unaffected). The in-process side (the queue consumer, the handlers, the reaper, the
 * worker's client) reads it; the test server keeps the real clock. So "deliver hours later" is the
 * consumer reading a message with its clock hours ahead, and "a job dispatched 55 minutes ago" is
 * the handler minting with its clock 55 minutes behind.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { vi } from 'vitest';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** Runs `fn` with the test process's clock `offsetMs` from now (negative: in the past). */
export async function atClockOffset<T>(offsetMs: number, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.now() + offsetMs));
  try {
    return await fn();
  } finally {
    vi.useRealTimers();
  }
}
