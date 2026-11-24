/* eslint-disable import/no-extraneous-dependencies */
/**
 * Rate limits on the jobs API. Each principal may call `POST /v1/jobs` (createJob),
 * `PATCH /v1/jobs/:jobId` (updateJob), the renewal route (renewToken) and the exchange route
 * (exchangeToken) a configured number of times per fixed window, counted in a shared store (a
 * Postgres `UNLOGGED` table in production; memory for tests and local runs).
 *
 * `off` (the default) touches no store. `log` counts and reports what `enforce` would refuse.
 * `enforce` answers 429 with `Retry-After` in the documented error shape. Unauthenticated requests
 * are not counted. A legacy handshake is counted by its job id (never the service account every
 * worker shares), a job token by its job, a user by id, an exchange by the worker's `sub` and by
 * the job. A store that fails lets the request through (fail open) with one error line a minute.
 *
 * Fixed `now` throughout (seconds). Reports never hold an id of a person or a token.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryRateLimitStore,
  checkRateLimit,
  enforceRateLimit,
  postgresRateLimitStore,
  rateLimitSubject,
  rateLimits,
  resetRateLimitState,
  type RateLimitStore,
} from '../../src/backend/limits/index.js';
import { caught, routeCtx, serializeArgs, testConfig, users } from '../../src/testing/index.js';

type Mode = 'off' | 'log' | 'enforce';

function config(mode: Mode | undefined, extra: Record<string, unknown> = {}) {
  return testConfig({
    api: {
      jobsApiLimits:
        mode === undefined ? undefined : { rateLimit: { mode, store: 'memory', ...extra } },
    } as any,
  });
}

/** A window boundary, so `now` sits 15 s into a 60 s window. */
const WINDOW_START = 1_800_000_000 - (1_800_000_000 % 60);
const NOW = WINDOW_START + 15;

function request(path = '/v1/jobs?token=abc') {
  return new Request(`https://scms.test${path}`, { method: 'POST' });
}

function spyStore(): RateLimitStore & { hit: ReturnType<typeof vi.fn> } {
  const memory = new MemoryRateLimitStore();
  return { hit: vi.fn((...args: Parameters<RateLimitStore['hit']>) => memory.hit(...args)) };
}

async function statusOf(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  if (thrown instanceof Response) return thrown;
  if (thrown) throw thrown;
  return undefined;
}

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetRateLimitState();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const reports = () =>
  warn.mock.calls.filter(([tag]) => tag === '[jobs-api-limits]').map(([, report]) => report);

const USER = { kind: 'user', id: 'user-1' } as const;

describe('rateLimits', () => {
  it('defaults: off, postgres, a 60 s window and the schema limits', () => {
    for (const cfg of [config(undefined), testConfig({ api: undefined } as any)]) {
      expect(rateLimits(cfg)).toEqual({
        mode: 'off',
        store: 'postgres',
        windowSeconds: 60,
        limits: {
          createJob: { user: 30 },
          updateJob: { user: 120, job: 300 },
          renewToken: { job: 12 },
          exchangeToken: { job: 12, workload: 600 },
        },
      });
    }
  });

  it('reads configured values; an out-of-range window or a bad limit reads the default', () => {
    const read = rateLimits(
      config('log', {
        windowSeconds: 120,
        limits: { createJob: { user: 5 }, updateJob: { job: -1 } },
      }),
    );
    expect(read.mode).toBe('log');
    expect(read.store).toBe('memory');
    expect(read.windowSeconds).toBe(120);
    expect(read.limits.createJob).toEqual({ user: 5 });
    expect(read.limits.updateJob).toEqual({ user: 120, job: 300 });
    expect(rateLimits(config('log', { windowSeconds: 5 })).windowSeconds).toBe(60);
    expect(rateLimits(config('log', { windowSeconds: 7200 })).windowSeconds).toBe(60);
  });
});

describe('enforceRateLimit', () => {
  it('off: no store call', async () => {
    const store = spyStore();
    for (let i = 0; i < 100; i++) {
      await enforceRateLimit(config('off'), request(), 'createJob', USER, { store, now: NOW });
    }
    await enforceRateLimit(config(undefined), request(), 'createJob', USER, { store, now: NOW });
    expect(store.hit).not.toHaveBeenCalled();
  });

  it('the 30th createJob call by a user in a window is allowed, the 31st refused in enforce', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('enforce');
    for (let i = 1; i <= 30; i++) {
      expect(
        await statusOf(enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW })),
        `call ${i}`,
      ).toBeUndefined();
    }
    const refused = await statusOf(
      enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW }),
    );
    expect(refused?.status).toBe(429);
    expect(await refused?.json()).toEqual({ status: 429, message: 'Too Many Requests' });
  });

  it('the 429 carries Retry-After equal to the seconds left in the window', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('enforce', { limits: { createJob: { user: 1 } } });
    await enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW });
    const refused = await statusOf(
      enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW }),
    );
    expect(refused?.headers.get('Retry-After')).toBe('45');
  });

  it('log: over the limit is allowed and reported once per request', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('log', { limits: { createJob: { user: 2 } } });
    for (let i = 0; i < 4; i++) {
      expect(
        await statusOf(enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW })),
      ).toBeUndefined();
    }
    expect(reports()).toHaveLength(2);
    expect(reports()[0]).toMatchObject({
      limit: 'rate',
      mode: 'log',
      group: 'createJob',
      principal: 'user',
      observed: 3,
      max: 2,
      route: { method: 'POST', path: '/v1/jobs' },
    });
  });

  it('a new window resets the count', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('enforce', { limits: { createJob: { user: 1 } } });
    await enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW });
    expect(
      (await statusOf(enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW })))
        ?.status,
    ).toBe(429);
    expect(
      await statusOf(
        enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: WINDOW_START + 60 }),
      ),
    ).toBeUndefined();
  });

  it('users and jobs are counted apart; two jobs are counted apart', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('enforce', { limits: { updateJob: { user: 1, job: 1 } } });
    const run = (subject: { kind: 'user' | 'job'; id: string }) =>
      statusOf(enforceRateLimit(cfg, request(), 'updateJob', subject, { store, now: NOW }));
    expect(await run({ kind: 'user', id: 'a' })).toBeUndefined();
    expect(await run({ kind: 'job', id: 'a' })).toBeUndefined();
    expect(await run({ kind: 'job', id: 'b' })).toBeUndefined();
    expect((await run({ kind: 'job', id: 'a' }))?.status).toBe(429);
  });

  it('no subject (anonymous) → not counted', async () => {
    const store = spyStore();
    await enforceRateLimit(config('enforce'), request(), 'createJob', null, { store, now: NOW });
    expect(store.hit).not.toHaveBeenCalled();
  });

  it('a kind with no limit in the group (a user on renewToken) → allowed, not counted', async () => {
    const store = spyStore();
    const decision = await checkRateLimit(config('enforce'), 'renewToken', USER, {
      store,
      now: NOW,
    });
    expect(decision.allowed).toBe(true);
    expect(store.hit).not.toHaveBeenCalled();
  });

  it('exchange: refused when either the workload or the job is over its limit', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('enforce', { limits: { exchangeToken: { workload: 2, job: 1 } } });
    const run = (subject: { kind: 'workload' | 'job'; id: string }) =>
      statusOf(enforceRateLimit(cfg, request(), 'exchangeToken', subject, { store, now: NOW }));
    expect(await run({ kind: 'job', id: 'job-1' })).toBeUndefined();
    expect((await run({ kind: 'job', id: 'job-1' }))?.status).toBe(429);
    expect(await run({ kind: 'workload', id: 'sa-sub' })).toBeUndefined();
    expect(await run({ kind: 'workload', id: 'sa-sub' })).toBeUndefined();
    expect((await run({ kind: 'workload', id: 'sa-sub' }))?.status).toBe(429);
  });

  it('a store that throws → allowed, one error line, no throw', async () => {
    const store: RateLimitStore = {
      hit: vi.fn(async () => {
        throw new Error('connection reset to db.internal:5432 password=hunter2');
      }),
    };
    const cfg = config('enforce', { limits: { createJob: { user: 1 } } });
    for (let i = 0; i < 5; i++) {
      expect(
        await statusOf(enforceRateLimit(cfg, request(), 'createJob', USER, { store, now: NOW })),
      ).toBeUndefined();
    }
    expect(error).toHaveBeenCalledOnce();
    const line = serializeArgs(error.mock.calls[0]);
    expect(line).toContain('[jobs-api-limits]');
    expect(line).not.toContain('hunter2');
  });

  it('reports hold group, principal kind, count and limit; no ids of people, no tokens', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = config('log', { limits: { createJob: { user: 1 } } });
    const subject = { kind: 'user', id: 'person-id-1234' } as const;
    await enforceRateLimit(cfg, request(), 'createJob', subject, { store, now: NOW });
    await enforceRateLimit(cfg, request(), 'createJob', subject, { store, now: NOW });
    const line = warn.mock.calls.map(serializeArgs).join('\n');
    expect(line).toContain('createJob');
    expect(line).not.toContain('person-id-1234');
    expect(line).not.toContain('token=abc');
  });

  it('the default store follows api.jobsApiLimits.rateLimit.store (memory: shared per process)', async () => {
    const cfg = config('enforce', { limits: { createJob: { user: 1 } } });
    await enforceRateLimit(cfg, request(), 'createJob', USER, { now: NOW });
    expect(
      (await statusOf(enforceRateLimit(cfg, request(), 'createJob', USER, { now: NOW })))?.status,
    ).toBe(429);
  });
});

describe('rateLimitSubject', () => {
  it('a legacy handshake is keyed by its jobId, not by the service account', async () => {
    const ctx = routeCtx({
      user: users.serviceAccount(),
      handshake: { jobId: 'job-9', jobType: 'CONVERTER_TASK' },
    });
    expect(rateLimitSubject(ctx as any)).toEqual({ kind: 'job', id: 'job-9' });
    const store = spyStore();
    await enforceRateLimit(config('log'), request(), 'updateJob', rateLimitSubject(ctx as any), {
      store,
      now: NOW,
    });
    expect(store.hit.mock.calls[0][0]).toBe('updateJob:job:job-9');
  });

  it('a job token is keyed by its job', () => {
    const ctx = routeCtx({ job: { jobId: 'job-7', jobType: 'CONVERTER_TASK' } });
    expect(rateLimitSubject(ctx as any)).toEqual({ kind: 'job', id: 'job-7' });
  });

  it('a user is keyed by user id', () => {
    const owner = users.workOwner();
    const ctx = routeCtx({ user: owner, curvenote: true });
    expect(rateLimitSubject(ctx as any)).toEqual({ kind: 'user', id: owner.id });
  });

  it('anonymous → null; a handshake with no job id → null (never the service account)', () => {
    expect(rateLimitSubject(routeCtx() as any)).toBeNull();
    // The shape a handshake with no job id claim would give (no verifier sets one): a plain object
    const noJobId = {
      authorized: { handshake: true, job: false },
      $handshakeClaims: { audience: 'CHECK', expiry: 0 },
      user: users.serviceAccount(),
    };
    expect(rateLimitSubject(noJobId)).toBeNull();
  });
});

describe('MemoryRateLimitStore', () => {
  it('counts per key and window', async () => {
    const store = new MemoryRateLimitStore();
    expect(await store.hit('k', 60, 60)).toBe(1);
    expect(await store.hit('k', 60, 60)).toBe(2);
    expect(await store.hit('k', 120, 60)).toBe(1);
    expect(await store.hit('other', 60, 60)).toBe(1);
  });

  it('MemoryRateLimitStore keeps at most maxKeys keys, dropping expired windows first', async () => {
    const store = new MemoryRateLimitStore({ maxKeys: 3 });
    await store.hit('old', 0, 60); // expires at 120
    await store.hit('a', 600, 60);
    await store.hit('b', 600, 60);
    await store.hit('c', 600, 60); // full: 'old' is expired and dropped first
    expect(store.size()).toBe(3);
    expect(await store.hit('a', 600, 60)).toBe(2);
    await store.hit('d', 600, 60); // none expired: the oldest entry goes
    expect(store.size()).toBe(3);
  });
});

describe('postgresRateLimitStore', () => {
  function fakePrisma(count = 1) {
    const queryRaw = vi.fn(async (..._args: unknown[]) => [{ count }]);
    const executeRaw = vi.fn(async (..._args: unknown[]) => 0);
    return {
      prisma: { $queryRaw: queryRaw, $executeRaw: executeRaw },
      queryRaw,
      executeRaw,
    };
  }
  const sql = (args: unknown[]) => (args[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ');

  it('postgresRateLimitStore sends the upsert with key, window_start, expires_at', async () => {
    const { prisma, queryRaw } = fakePrisma(7);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const store = postgresRateLimitStore(async () => prisma as any);
    expect(await store.hit('createJob:user:u-1', WINDOW_START, 60)).toBe(7);
    expect(queryRaw).toHaveBeenCalledOnce();
    const args = queryRaw.mock.calls[0];
    expect(sql(args).trim()).toBe(
      'INSERT INTO "RateLimitCounter" ("key", "window_start", "count", "expires_at") VALUES (?, ?, 1, ?) ON CONFLICT ("key", "window_start") DO UPDATE SET "count" = "RateLimitCounter"."count" + 1 RETURNING "count"',
    );
    expect(args.slice(1)).toEqual([
      'createJob:user:u-1',
      BigInt(WINDOW_START),
      BigInt(WINDOW_START + 120),
    ]);
  });

  it('postgresRateLimitStore runs the cleanup on about 1 in 200 hits', async () => {
    const { prisma, executeRaw } = fakePrisma();
    const store = postgresRateLimitStore(async () => prisma as any);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    await store.hit('k', WINDOW_START, 60);
    expect(executeRaw).not.toHaveBeenCalled();
    random.mockReturnValue(0.001);
    await store.hit('k', WINDOW_START, 60);
    expect(executeRaw).toHaveBeenCalledOnce();
    const args = executeRaw.mock.calls[0];
    expect(sql(args).trim()).toBe('DELETE FROM "RateLimitCounter" WHERE "expires_at" < ?');
    expect(args[1]).toBe(BigInt(WINDOW_START));
  });

  it('a count returned as a bigint is a number', async () => {
    const { prisma } = fakePrisma();
    prisma.$queryRaw = vi.fn(async () => [{ count: BigInt(3) }]) as any;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(await postgresRateLimitStore(async () => prisma as any).hit('k', 0, 60)).toBe(3);
  });
});
