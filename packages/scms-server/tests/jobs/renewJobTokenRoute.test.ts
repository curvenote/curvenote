/* eslint-disable import/no-extraneous-dependencies */
/**
 * `renewJobTokenForRequest`, behind `POST /v1/jobs/:jobId/token`. A job token for this
 * job, live or expired under five minutes ago, buys a new token reaching no further (renewal rules:
 * `renewJobToken`, tested in tests/machine-tokens/renew.test.ts). Every failure is a bare 401 but a
 * wider request (403) and a token for another job (403, decided only once the token verified).
 *
 * Mocked: the config and `dbJobTokenLookup` (rows from `memoryJobLookup`).
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { JobRegistration } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import {
  caught,
  jobRow,
  legacy,
  machine,
  memoryJobLookup,
  serializeArgs,
  testConfig,
  testTokenProfile,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  lookup: undefined as any,
  touched: [] as string[],
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
// A renewal counts as activity for the stale job reaper while it is not off
vi.mock('../../src/backend/jobs/tokenExchange/touch.server.js', () => ({
  touchRunningJob: vi.fn(async (jobId: string) => {
    state.touched.push(jobId);
  }),
}));
vi.mock('../../src/backend/jobs/profiles/tokenVersion.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbJobTokenLookup: () => state.lookup,
}));

import { renewJobTokenForRequest } from '../../src/backend/jobTokenContext.server.js';
import { CORE_TOKEN_PROFILES } from '../../src/backend/jobs/profiles/index.js';
import { verifyJobToken } from '../../src/backend/machine-tokens/index.js';

const CONVERTER = CORE_TOKEN_PROFILES.CONVERTER_TASK;
const JOB = {
  id: 'job-1',
  type: 'CONVERTER_TASK',
  invokedBy: 'user-invoker',
  workId: 'work-1',
  workVersionId: 'wv-1',
  upload: { cdn: 'cdn-1', keyPrefix: 'abc-uuid/' },
};
const now = () => Math.floor(Date.now() / 1000);

const spies: ReturnType<typeof vi.spyOn>[] = [];
const lines = () => spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));

function request(token: string | null, body?: unknown, path = '/v1/jobs/job-1/token') {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request(`https://scms.test${path}`, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function renew(
  token: string | null,
  body?: unknown,
  jobId = 'job-1',
  extensionJobs: JobRegistration[] = [],
) {
  try {
    return await renewJobTokenForRequest(request(token, body), jobId, extensionJobs);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
  }
}

function payload(token: string) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
}

beforeEach(() => {
  state.config = testConfig();
  state.touched = [];
  state.lookup = memoryJobLookup([
    jobRow({ id: 'job-1' }),
    jobRow({ id: 'job-2' }),
    jobRow({ id: 'job-done', status: JobStatus.COMPLETED }),
    jobRow({ id: 'job-revoked', token_version: 2 }),
    jobRow({ id: 'job-check', job_type: 'CHECK' }),
    jobRow({ id: 'job-ext', job_type: 'TEST_EXTENSION_JOB' }),
  ]);
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, level).mockImplementation(() => undefined));
  }
});

afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('POST /v1/jobs/:jobId/token', () => {
  test('renews a CONVERTER_TASK token: same grants, new jti, ver kept', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER, tokenVersion: 1 });
    const response = await renew(held);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(['expires_at', 'token']);
    const verified = await verifyJobToken(body.token, await machine.keys(), { jobs: state.lookup });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.claims.authorization_details).toEqual(payload(held).authorization_details);
    expect(verified.claims.jti).not.toBe(payload(held).jti);
    expect(verified.claims.ver).toBe(1);
    expect(body.expires_at).toBe(verified.claims.exp);
  });

  test('response has Cache-Control: no-store', async () => {
    const response = await renew(await machine.jobToken(JOB, { profile: CONVERTER }));
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  test('fewer grants on request', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    const wanted = [{ type: 'job', id: 'job-1', actions: ['update'] }];
    const response = await renew(held, { authorization_details: wanted });
    expect(response.status).toBe(200);
    expect(payload((await response.json()).token).authorization_details).toEqual(wanted);
  });

  test('an empty JSON object keeps the same grants', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    const response = await renew(held, {});
    expect(response.status).toBe(200);
    expect(payload((await response.json()).token).authorization_details).toEqual(
      payload(held).authorization_details,
    );
  });

  test('wider grants → 403', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    const wider = [{ type: 'job', id: 'job-1', actions: ['update', 'read'] }];
    expect((await renew(held, { authorization_details: wider })).status).toBe(403);
  });

  test('CHECK is not renewable → 401', async () => {
    const held = await machine.jobToken(
      { id: 'job-check', type: 'CHECK', invokedBy: 'user-invoker' },
      { profile: CORE_TOKEN_PROFILES.CHECK },
    );
    expect((await renew(held, undefined, 'job-check')).status).toBe(401);
  });

  test('expired 4 min ago → 200; 6 min ago → 401', async () => {
    const fourAgo = await machine.jobToken(JOB, {
      profile: CONVERTER,
      now: now() - CONVERTER.ttlSeconds - 240,
    });
    expect((await renew(fourAgo)).status).toBe(200);
    const sixAgo = await machine.jobToken(JOB, {
      profile: CONVERTER,
      now: now() - CONVERTER.ttlSeconds - 360,
    });
    expect((await renew(sixAgo)).status).toBe(401);
  });

  test('a chain past its maxTotalSeconds → 401', async () => {
    const profile = testTokenProfile('TEST_EXTENSION_JOB', {
      ttlSeconds: 600,
      maxTotalSeconds: 600,
    });
    const extensionJobs = [
      { jobType: 'TEST_EXTENSION_JOB', handler: async () => undefined, tokenProfile: profile },
    ] as JobRegistration[];
    const ext = { id: 'job-ext', type: 'TEST_EXTENSION_JOB', invokedBy: 'user-invoker' };
    const live = await machine.jobToken(ext, { profile });
    expect((await renew(live, undefined, 'job-ext', extensionJobs)).status).toBe(200);
    const atTheEnd = await machine.jobToken(ext, { profile, now: now() - 660 });
    expect((await renew(atTheEnd, undefined, 'job-ext', extensionJobs)).status).toBe(401);
  });

  test('an extension job type renews only with the extension jobs passed', async () => {
    const profile = testTokenProfile('TEST_EXTENSION_JOB');
    const extensionJobs = [
      { jobType: 'TEST_EXTENSION_JOB', handler: async () => undefined, tokenProfile: profile },
    ] as JobRegistration[];
    const held = await machine.jobToken(
      { id: 'job-ext', type: 'TEST_EXTENSION_JOB', invokedBy: 'user-invoker' },
      { profile },
    );
    expect((await renew(held, undefined, 'job-ext', extensionJobs)).status).toBe(200);
    expect((await renew(held, undefined, 'job-ext', [])).status).toBe(401);
  });

  test('finished job → 401', async () => {
    const held = await machine.jobToken({ ...JOB, id: 'job-done' }, { profile: CONVERTER });
    expect((await renew(held, undefined, 'job-done')).status).toBe(401);
  });

  test('revoked → 401', async () => {
    const held = await machine.jobToken({ ...JOB, id: 'job-revoked' }, { profile: CONVERTER });
    expect((await renew(held, undefined, 'job-revoked')).status).toBe(401);
  });

  test('token for another job id → 403', async () => {
    const held = await machine.jobToken({ ...JOB, id: 'job-2' }, { profile: CONVERTER });
    const response = await renew(held, undefined, 'job-1');
    expect(response.status).toBe(403);
    expect(await response.clone().text()).not.toContain('token');
  });

  test('legacy handshake → 401', async () => {
    expect((await renew(legacy.jobToken('job-1', 'CONVERTER_TASK'))).status).toBe(401);
  });

  test('a cron token, a queue stamp, no header or another key → 401', async () => {
    expect((await renew(await machine.cronToken({ method: 'POST', path: '/v1/x' }))).status).toBe(
      401,
    );
    expect(
      (await renew(await machine.queueStamp({ id: 'job-1', type: 'CONVERTER_TASK' }))).status,
    ).toBe(401);
    expect((await renew(null)).status).toBe(401);
    expect(
      (await renew(await machine.jobToken(JOB, { profile: CONVERTER, key: 'other' }))).status,
    ).toBe(401);
  });

  test('api.machineTokens absent → 401', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    state.config = testConfig({ api: { machineTokens: undefined } });
    expect((await renew(held)).status).toBe(401);
  });

  test('a body that is not a JSON object with an authorization_details list → 400', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, 'not json')).status).toBe(400);
    expect((await renew(held, [])).status).toBe(400);
    expect((await renew(held, { authorization_details: 'all' })).status).toBe(400);
  });

  test('an invalid detail in the request → 401', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect(
      (
        await renew(held, {
          authorization_details: [
            { type: 'endpoint', method: 'GET', path: '/v1', actions: ['invoke'] },
          ],
        })
      ).status,
    ).toBe(401);
  });

  test('logs the old and the new jti, never a token', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    const response = await renew(held);
    const { token } = await response.json();
    const renewed = lines().filter((line) => line.startsWith('[job-token] renewed'));
    expect(renewed).toHaveLength(1);
    expect(renewed[0]).toContain(payload(held).jti);
    expect(renewed[0]).toContain(payload(token).jti);
    await renew(
      await machine.jobToken({ ...JOB, id: 'job-done' }, { profile: CONVERTER }),
      undefined,
      'job-done',
    );
    for (const line of lines()) {
      expect(line).not.toContain(held);
      expect(line).not.toContain(token);
    }
  });

  test('the thrown refusals are Responses', async () => {
    const thrown = await caught(() => renewJobTokenForRequest(request(null), 'job-1', []));
    expect(thrown).toBeInstanceOf(Response);
  });
});

describe('a renewal counts as activity for the stale job reaper', () => {
  test('with api.jobReaper.mode off (the default) a renewal writes nothing to the job', async () => {
    for (const jobReaper of [undefined, { mode: 'off' }]) {
      state.config = testConfig({ api: { jobReaper } as any });
      const response = await renew(await machine.jobToken(JOB, { profile: CONVERTER }));
      expect(response.status).toBe(200);
    }
    expect(state.touched).toEqual([]);
  });

  test('with the reaper on or in dry-run a successful renewal touches its RUNNING job', async () => {
    for (const mode of ['on', 'dry-run']) {
      state.touched = [];
      state.config = testConfig({
        api: { jobReaper: { mode, thresholdsMinutes: { CONVERTER_TASK: 60 } } } as any,
      });
      const response = await renew(await machine.jobToken(JOB, { profile: CONVERTER }));
      expect(response.status).toBe(200);
      expect(state.touched, mode).toEqual(['job-1']);
    }
  });

  test('a refused renewal touches nothing', async () => {
    state.config = testConfig({ api: { jobReaper: { mode: 'on' } } as any });
    const held = await machine.jobToken({ ...JOB, id: 'job-revoked' }, { profile: CONVERTER });
    const response = await renew(held, undefined, 'job-revoked');
    expect(response.status).toBe(401);
    expect(state.touched).toEqual([]);
  });
});

/**
 * The renewal reads its body with `readTokenRouteBody`, capped at
 * `api.jobsApiLimits.payload.maxBytes.tokenRoutes` (16 KiB). Off (the default) reads it whole;
 * an empty body renews in every mode.
 */
/**
 * The held token is verified before the body is read, so an unauthenticated caller never gets a
 * body parsed (or a 400 / 413 that tells it about the body) and never makes the server buffer a
 * large one.
 */
describe('POST /v1/jobs/:jobId/token verifies before it reads', () => {
  const big = JSON.stringify({ pad: 'x'.repeat(17 * 1024) });

  test('a bad token with a junk body → 401, not 400', async () => {
    expect((await renew('not-a-token', 'not json')).status).toBe(401);
    expect((await renew(null, 'not json')).status).toBe(401);
    expect((await renew(legacy.jobToken('job-1', 'CONVERTER_TASK'), 'not json')).status).toBe(401);
  });

  test('a token signed by another key with a junk or oversized body → 401', async () => {
    const other = await machine.jobToken(JOB, { profile: CONVERTER, key: 'other' });
    expect((await renew(other, 'not json')).status).toBe(401);
    expect((await renew(other, big)).status).toBe(401);
  });

  test('a revoked or finished job token with an oversized body → 401, not 413', async () => {
    const revoked = await machine.jobToken({ ...JOB, id: 'job-revoked' }, { profile: CONVERTER });
    expect((await renew(revoked, big, 'job-revoked')).status).toBe(401);
    const done = await machine.jobToken({ ...JOB, id: 'job-done' }, { profile: CONVERTER });
    expect((await renew(done, big, 'job-done')).status).toBe(401);
  });

  test('a token for another job with a junk body → 403, not 400', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, 'not json', 'job-2')).status).toBe(403);
  });

  test('the body is not read before the token verified', async () => {
    let read = false;
    const body = new ReadableStream(
      {
        pull(controller) {
          read = true;
          controller.enqueue(new TextEncoder().encode('{}'));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const req = new Request('https://scms.test/v1/jobs/job-1/token', {
      method: 'POST',
      headers: { Authorization: 'Bearer not-a-token', 'Content-Type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit);
    const response = await renewJobTokenForRequest(req, 'job-1', []).catch((e) => e as Response);
    expect(response.status).toBe(401);
    expect(read).toBe(false);
  });
});

describe('POST /v1/jobs/:jobId/token payload cap', () => {
  const big = JSON.stringify({ pad: 'x'.repeat(17 * 1024) });

  test('enforce: a body over 16 KiB → 413', async () => {
    state.config = testConfig({ api: { jobsApiLimits: { payload: { mode: 'enforce' } } } as any });
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, big)).status).toBe(413);
  });

  test('off (the default): a body over 16 KiB → 413, the cap is enforced on this route', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, big)).status).toBe(413);
  });

  test('log: a body over 16 KiB → 413 as well', async () => {
    state.config = testConfig({ api: { jobsApiLimits: { payload: { mode: 'log' } } } as any });
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, big)).status).toBe(413);
  });

  test('a small body with extra keys is read and renews', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held, { pad: 'x' })).status).toBe(200);
  });

  test('enforce: an empty body with no content type still renews', async () => {
    state.config = testConfig({ api: { jobsApiLimits: { payload: { mode: 'enforce' } } } as any });
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held)).status).toBe(200);
  });
});

/**
 * A renewal is counted (group renewToken, by the token's job) once the token verified
 * and is for this job. A refused renewal is not counted. Off by default.
 */
describe('POST /v1/jobs/:jobId/token rate limit', () => {
  const enforce = (renewToken: Record<string, number>) =>
    testConfig({
      api: {
        jobsApiLimits: { rateLimit: { mode: 'enforce', store: 'memory', limits: { renewToken } } },
      } as any,
    });

  beforeEach(async () => {
    const { resetRateLimitState } = await import('../../src/backend/limits/index.js');
    resetRateLimitState();
  });

  test('enforce: the second renewal for a job in a window → 429 with Retry-After', async () => {
    state.config = enforce({ job: 1 });
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    expect((await renew(held)).status).toBe(200);
    const refused = await renew(held);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  test('another job is counted apart', async () => {
    state.config = enforce({ job: 1 });
    expect((await renew(await machine.jobToken(JOB, { profile: CONVERTER }))).status).toBe(200);
    const other = await machine.jobToken({ ...JOB, id: 'job-2' }, { profile: CONVERTER });
    expect((await renew(other, undefined, 'job-2')).status).toBe(200);
  });

  test('a refused renewal is not counted', async () => {
    state.config = enforce({ job: 1 });
    await renew(legacy.jobToken('job-1', 'CONVERTER_TASK'));
    await renew(await machine.jobToken(JOB, { profile: CONVERTER }), undefined, 'job-2');
    expect((await renew(await machine.jobToken(JOB, { profile: CONVERTER }))).status).toBe(200);
  });

  test('off (the default): renewals are never refused for rate', async () => {
    const held = await machine.jobToken(JOB, { profile: CONVERTER });
    for (let i = 0; i < 20; i++) expect((await renew(held)).status).toBe(200);
  });
});
