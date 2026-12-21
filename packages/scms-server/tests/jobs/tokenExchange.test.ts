/* eslint-disable import/no-extraneous-dependencies */
/**
 * `POST /v1/jobs/:jobId/token/exchange`. A worker sends its Google identity token as
 * the bearer and gets back a job token with exactly the grants stored on the job at dispatch
 * (`Job.token_details`), never grants computed from the request. It may ask for fewer; a wider
 * request is 403. Only while the job is QUEUED or RUNNING, its type is one the identity's worker
 * rule lists, it has an invoker and a token profile, and its `token_version` is the one stored at
 * dispatch (a bump revokes the exchange as it revokes every token).
 *
 * Off (no `api.platformIdentity`, or empty audiences or workers) → 404, as before the route
 * existed. Every identity or job failure is the same 401. The route never runs `withContext`: a
 * Google token is not an SCMS credential. Nothing logs a token or an identity token: the lines
 * carry the job id, the step, the failure, the minted `jti` and the service account.
 *
 * Real tokens throughout: identity tokens from the test issuer (`identity.token`), job tokens
 * minted and verified with the test machine keys. The job row, `touch` and the key source are
 * injected.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import { createLocalJWKSet } from 'jose';
import {
  TEST_IDENTITY_ISSUER,
  identity,
  identityConfig,
  machine,
  memoryJobLookup,
  serializeArgs,
  testConfig,
  testIdentityJwks,
} from '../../src/testing/index.js';

const withContext = vi.hoisted(() => vi.fn());
const prismaFindUnique = vi.hoisted(() => vi.fn());
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({ job: { findUnique: prismaFindUnique } })),
}));
vi.mock('../../src/backend/context.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  withContext,
}));

const { handleTokenExchange } = await import('../../src/backend/jobs/tokenExchange/index.js');
const { CORE_TOKEN_PROFILES } = await import('../../src/backend/jobs/profiles/index.js');
const { verifyJobToken } = await import('../../src/backend/machine-tokens/index.js');
const { MemoryRateLimitStore } = await import('../../src/backend/limits/index.js');

const JOB_ID = 'job-convert-1';
const CHECK_JOB_ID = 'job-check-1';
const INVOKER = 'user-invoker';
const WV = '0190c3a4-0000-7000-8000-0000000000a1';
const CDN = 'https://prv.scms.test/';
const CDN_KEY = '0190c3a4-0000-7000-8000-0000000000b1';

const STORED = CORE_TOKEN_PROFILES.CONVERTER_TASK.details({
  id: JOB_ID,
  type: 'CONVERTER_TASK',
  invokedBy: INVOKER,
  workId: 'work-1',
  workVersionId: WV,
  upload: { cdn: CDN, keyPrefix: CDN_KEY },
});

/** The nonce the dispatch published with the job, and the hash it stored. */
const NONCE = 'job-convert-1-dispatch-nonce-0123456789abcdefgh';
const NONCE_SHA256 = createHash('sha256').update(NONCE).digest('hex');

type Row = {
  id: string;
  job_type: string;
  status: JobStatus;
  token_version: number;
  invoked_by_id: string | null;
  invoked_by?: { disabled: boolean; pending: boolean; ready_for_approval: boolean } | null;
  token_details: unknown;
};

function converterRow(extra: Partial<Row> = {}): Row {
  return {
    id: JOB_ID,
    job_type: 'CONVERTER_TASK',
    status: JobStatus.RUNNING,
    token_version: 1,
    invoked_by_id: INVOKER,
    token_details: { ver: 1, authorization_details: STORED, nonce_sha256: NONCE_SHA256 },
    ...extra,
  };
}

let rows: Map<string, Row>;
const touch = vi.fn(async () => undefined);
const keys = createLocalJWKSet(testIdentityJwks());

function config(api: Record<string, unknown> = {}) {
  return testConfig({
    api: {
      platformIdentity: identityConfig({ dispatch: { CONVERTER_TASK: 'exchange' } }),
      machineTokenFormats: { jobs: { CONVERTER_TASK: 'scoped' } },
      ...api,
    } as any,
  });
}

function request(
  opts: {
    method?: string;
    token?: string | null;
    body?: BodyInit;
    jobId?: string;
    /** Added to a JSON object body (or as the body) unless null; default the dispatch's. */
    nonce?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.token !== null) headers.Authorization = `Bearer ${opts.token ?? 'missing'}`;
  const method = opts.method ?? 'POST';
  return new Request(`https://scms.test/v1/jobs/${opts.jobId ?? JOB_ID}/token/exchange`, {
    method,
    headers,
    body: method === 'GET' ? undefined : withNonce(opts.body, opts.nonce),
  });
}

/** The body with the nonce added: as `{ nonce }` for no body, into a JSON object otherwise. */
function withNonce(body: BodyInit | undefined, nonce: unknown = NONCE): BodyInit | undefined {
  if (nonce === null) return body;
  if (body === undefined) return JSON.stringify({ nonce });
  if (typeof body !== 'string') return body;
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !('nonce' in parsed)) {
      return JSON.stringify({ nonce, ...parsed });
    }
  } catch {
    // not JSON: sent as it is
  }
  return body;
}

async function exchange(
  req: Request,
  opts: { jobId?: string; config?: AppConfig } = {},
): Promise<Response> {
  return handleTokenExchange(req, opts.jobId ?? JOB_ID, {
    config: opts.config ?? config(),
    extensionJobs: [],
    keys,
    findJob: async (id) => {
      const row = rows.get(id);
      return row ? structuredClone(row) : null;
    },
    touch,
  });
}

async function good(body?: BodyInit, jobId = JOB_ID) {
  return exchange(request({ token: await identity.token(), body, jobId }), { jobId });
}

async function verified(token: string, row = converterRow()) {
  return verifyJobToken(token, await machine.keys(), {
    jobs: memoryJobLookup([
      { id: row.id, job_type: row.job_type, status: row.status, token_version: row.token_version },
    ]),
  });
}

let spies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  rows = new Map([[JOB_ID, converterRow()]]);
  rows.set(CHECK_JOB_ID, {
    ...converterRow(),
    id: CHECK_JOB_ID,
    job_type: 'CHECK',
    token_details: {
      ver: 1,
      authorization_details: [{ type: 'job', id: CHECK_JOB_ID, actions: ['update'] }],
      nonce_sha256: NONCE_SHA256,
    },
  });
  touch.mockClear();
  withContext.mockReset();
  spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined),
  );
});

afterEach(() => spies.forEach((spy) => spy.mockRestore()));

function logged(): string {
  return spies.flatMap((spy) => spy.mock.calls.map(serializeArgs)).join('\n');
}

describe('handleTokenExchange: success', () => {
  test('a listed converter identity gets a job token for a RUNNING CONVERTER_TASK job', async () => {
    const response = await good();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      token_type: 'Bearer',
      issued_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      expires_in: 3600,
    });
    const result = await verified(body.access_token);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.claims.authorization_details).toEqual(STORED);
    expect(result.claims.ver).toBe(1);
    expect(result.claims.sub).toBe(INVOKER);
    expect(result.claims.act).toEqual({
      sub: `job:${JOB_ID}`,
      client: CORE_TOKEN_PROFILES.CONVERTER_TASK.client,
      job_type: 'CONVERTER_TASK',
    });
  });

  test('the same for a QUEUED job', async () => {
    rows.set(JOB_ID, converterRow({ status: JobStatus.QUEUED }));
    expect((await good()).status).toBe(200);
  });

  test('the minted token carries the token_version stored at dispatch (the current one)', async () => {
    rows.set(
      JOB_ID,
      converterRow({
        token_version: 2,
        token_details: { ver: 2, authorization_details: STORED, nonce_sha256: NONCE_SHA256 },
      }),
    );
    const body = await (await good()).json();
    const result = await verified(body.access_token, rows.get(JOB_ID));
    expect(result.ok && result.claims.ver).toBe(2);
  });

  test('a body with only the nonce means the stored details', async () => {
    for (const body of [undefined, '{}']) {
      const response = await good(body);
      expect(response.status, String(body)).toBe(200);
      const result = await verified((await response.json()).access_token);
      expect(result.ok && result.claims.authorization_details).toEqual(STORED);
    }
  });

  test('fewer details requested → 200 with those details', async () => {
    const fewer = [{ type: 'job', id: JOB_ID, actions: ['update'] }];
    const response = await good(JSON.stringify({ authorization_details: fewer }));
    expect(response.status).toBe(200);
    const result = await verified((await response.json()).access_token);
    expect(result.ok && result.claims.authorization_details).toEqual(fewer);
  });

  test('a narrower upload prefix is fewer, and allowed', async () => {
    const narrower = [
      { type: 'upload', cdn: CDN, key_prefix: `${CDN_KEY}/figures/`, actions: ['stage'] },
    ];
    const response = await good(JSON.stringify({ authorization_details: narrower }));
    expect(response.status).toBe(200);
  });

  test('the minted token carries only the members each detail type defines', async () => {
    const asked = [
      { type: 'job', id: JOB_ID, actions: ['update'], extra: 'x' },
      { type: 'upload', cdn: CDN, key_prefix: `${CDN_KEY}/`, actions: ['stage'], note: 'y' },
    ];
    const response = await good(JSON.stringify({ authorization_details: asked }));
    expect(response.status).toBe(200);
    const { access_token } = await response.json();
    const result = await verified(access_token);
    expect(result.ok && result.claims.authorization_details).toEqual([
      { type: 'job', id: JOB_ID, actions: ['update'] },
      { type: 'upload', cdn: CDN, key_prefix: `${CDN_KEY}/`, actions: ['stage'] },
    ]);
    expect(Buffer.from(access_token.split('.')[1], 'base64url').toString()).not.toMatch(
      /extra|note/,
    );
  });

  test('duplicate details and actions are removed', async () => {
    const asked = [
      { type: 'job', id: JOB_ID, actions: ['update', 'update'] },
      { type: 'job', id: JOB_ID, actions: ['update'] },
    ];
    const response = await good(JSON.stringify({ authorization_details: asked }));
    const result = await verified((await response.json()).access_token);
    expect(result.ok && result.claims.authorization_details).toEqual([
      { type: 'job', id: JOB_ID, actions: ['update'] },
    ]);
  });

  test('stored details with a made-up member are minted without it', async () => {
    rows.set(
      JOB_ID,
      converterRow({
        token_details: {
          ver: 1,
          authorization_details: [{ type: 'job', id: JOB_ID, actions: ['update'], extra: 'x' }],
          nonce_sha256: NONCE_SHA256,
        },
      }),
    );
    const result = await verified((await (await good()).json()).access_token);
    expect(result.ok && result.claims.authorization_details).toEqual([
      { type: 'job', id: JOB_ID, actions: ['update'] },
    ]);
  });

  test('success touches the job', async () => {
    await good();
    expect(touch).toHaveBeenCalledOnce();
    expect(touch).toHaveBeenCalledWith(JOB_ID);
  });

  test('Cache-Control: no-store on success', async () => {
    expect((await good()).headers.get('cache-control')).toBe('no-store');
  });

  test('logs hold job id, jti, worker email; never a token', async () => {
    const idToken = await identity.token();
    const response = await exchange(request({ token: idToken }));
    const { access_token } = await response.json();
    const lines = logged();
    expect(lines).toContain('[token-exchange] issued');
    expect(lines).toContain(JOB_ID);
    expect(lines).toContain(TEST_IDENTITY_ISSUER.workerEmail);
    const jti = JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url').toString()).jti;
    expect(lines).toContain(jti);
    expect(lines).not.toContain(idToken);
    expect(lines).not.toContain(access_token);
    expect(lines).not.toContain('eyJ');
  });

  test('never runs withContext', async () => {
    await good();
    await exchange(request({ token: 'garbage' }));
    expect(withContext).not.toHaveBeenCalled();
  });
});

describe('handleTokenExchange: refusals', () => {
  test('feature off (no workers) → 404, empty body', async () => {
    const off = testConfig({ api: { platformIdentity: identityConfig({ workers: [] }) } as any });
    const response = await exchange(request({ token: await identity.token() }), { config: off });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
  });

  test('feature off (no platformIdentity) → 404, empty body', async () => {
    const response = await exchange(request({ token: await identity.token() }), {
      config: testConfig(),
    });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
    expect(touch).not.toHaveBeenCalled();
  });

  test('GET → 405', async () => {
    const response = await exchange(request({ method: 'GET', token: await identity.token() }));
    expect(response.status).toBe(405);
  });

  test('no Authorization, a bad identity → 401', async () => {
    expect((await exchange(request({ token: null }))).status).toBe(401);
    expect((await exchange(request({ token: 'garbage' }))).status).toBe(401);
    expect((await exchange(request({ token: await identity.token({ sub: '42' }) }))).status).toBe(
      401,
    );
  });

  test('wrong audience, unlisted email, another key → 401', async () => {
    for (const token of [
      await identity.token({ aud: 'https://converter-abc-uc.a.run.app' }),
      await identity.token({ email: 'other@p.iam.gserviceaccount.com' }),
      await identity.token({}, { key: 'other' }),
    ]) {
      expect((await exchange(request({ token }))).status).toBe(401);
    }
  });

  test('job missing, COMPLETED, FAILED, CANCELLED, BLOCKED, SCHEDULED → 401 with the same body', async () => {
    const bodies: string[] = [];
    const missing = await exchange(request({ token: await identity.token(), jobId: 'nope' }), {
      jobId: 'nope',
    });
    expect(missing.status).toBe(401);
    bodies.push(await missing.text());
    for (const status of [
      JobStatus.COMPLETED,
      JobStatus.FAILED,
      JobStatus.CANCELLED,
      JobStatus.BLOCKED,
      JobStatus.SCHEDULED,
    ]) {
      rows.set(JOB_ID, converterRow({ status }));
      const response = await good();
      expect(response.status, status).toBe(401);
      bodies.push(await response.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(touch).not.toHaveBeenCalled();
  });

  test('once the type reads bearer (dispatch set back, or its format legacy), a job dispatched for exchange is refused (401)', async () => {
    const refused = [
      config({ platformIdentity: identityConfig({ dispatch: { CONVERTER_TASK: 'bearer' } }) }),
      config({ platformIdentity: identityConfig({ dispatch: {} }) }),
      config({ machineTokenFormats: { jobs: { CONVERTER_TASK: 'legacy' } } }),
    ];
    for (const cfg of refused) {
      const response = await exchange(request({ token: await identity.token() }), { config: cfg });
      expect(response.status).toBe(401);
    }
    expect(touch).not.toHaveBeenCalled();
    expect(logged()).toContain('"step":"job"');
    expect(logged()).toContain('"failure":"dispatch"');
  });

  test('both and exchange still exchange', async () => {
    for (const mode of ['both', 'exchange']) {
      const cfg = config({
        platformIdentity: identityConfig({ dispatch: { CONVERTER_TASK: mode } }),
      });
      const response = await exchange(request({ token: await identity.token() }), { config: cfg });
      expect(response.status, mode).toBe(200);
    }
  });

  test('each exchange mints a fresh orig_iat (a renewal chain starts at the exchange)', async () => {
    const first = await (await good()).json();
    const claims = JSON.parse(
      Buffer.from(first.access_token.split('.')[1], 'base64url').toString(),
    );
    expect(claims.orig_iat).toBe(claims.iat);
  });

  test('no nonce, an empty body or {} → 401 with the same body as every job refusal', async () => {
    const bodies: string[] = [];
    const missing = await exchange(request({ token: await identity.token(), jobId: 'nope' }), {
      jobId: 'nope',
    });
    bodies.push(await missing.text());
    for (const body of [undefined, '', '{}']) {
      const response = await exchange(
        request({ token: await identity.token(), body, nonce: null }),
      );
      expect(response.status, String(body)).toBe(401);
      bodies.push(await response.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(touch).not.toHaveBeenCalled();
  });

  test("a wrong nonce, another job's nonce or a nonce that is not a string → 401", async () => {
    for (const nonce of [
      'wrong',
      `${NONCE}x`,
      NONCE.slice(1),
      NONCE_SHA256,
      42,
      [NONCE],
      { NONCE },
    ]) {
      const response = await exchange(request({ token: await identity.token(), nonce }));
      expect(response.status, JSON.stringify(nonce)).toBe(401);
    }
    expect(touch).not.toHaveBeenCalled();
  });

  test('stored token_details with no nonce hash (or a malformed one) → 401', async () => {
    for (const nonce_sha256 of [undefined, '', 'abc', NONCE]) {
      rows.set(
        JOB_ID,
        converterRow({ token_details: { ver: 1, authorization_details: STORED, nonce_sha256 } }),
      );
      expect((await good()).status, String(nonce_sha256)).toBe(401);
    }
  });

  test('a nonce refusal is logged as step nonce, never with the nonce', async () => {
    await exchange(request({ token: await identity.token(), nonce: 'wrong-nonce-value' }));
    await exchange(request({ token: await identity.token(), nonce: null }));
    expect(logged()).toContain('"step":"nonce"');
    expect(logged()).not.toContain('wrong-nonce-value');
    await good();
    expect(logged()).not.toContain(NONCE);
  });

  test("job type not in the identity's jobTypes (CHECK for the converter identity) → 401", async () => {
    expect((await good(undefined, CHECK_JOB_ID)).status).toBe(401);
  });

  test('token_details null or malformed → 401', async () => {
    for (const token_details of [
      null,
      STORED,
      { ver: 1 },
      { ver: 1, authorization_details: [{ type: 'job', id: JOB_ID }] },
      {
        ver: 1,
        authorization_details: [
          { type: 'endpoint', method: 'POST', path: '/x', actions: ['invoke'] },
        ],
      },
      { ver: '1', authorization_details: STORED },
    ]) {
      rows.set(JOB_ID, converterRow({ token_details }));
      expect((await good()).status, JSON.stringify(token_details)).toBe(401);
    }
  });

  test('revoked: a token_version bumped since dispatch → 401', async () => {
    rows.set(JOB_ID, converterRow({ token_version: 2 }));
    expect((await good()).status).toBe(401);
  });

  test('invoked_by_id null → 401 (no delegation from nobody)', async () => {
    rows.set(JOB_ID, converterRow({ invoked_by_id: null }));
    expect((await good()).status).toBe(401);
  });

  test.each([
    ['disabled', { disabled: true, pending: false, ready_for_approval: false }],
    ['pending', { disabled: false, pending: true, ready_for_approval: false }],
    ['waiting for approval', { disabled: false, pending: false, ready_for_approval: true }],
  ])('owner %s → 401 (the minted token could never verify)', async (_name, invoked_by) => {
    rows.set(JOB_ID, converterRow({ invoked_by }));
    expect((await good()).status).toBe(401);
    expect(touch).not.toHaveBeenCalled();
  });

  test('an inactive owner behind a wrong nonce or bad body answers as any job does', async () => {
    rows.set(
      JOB_ID,
      converterRow({ invoked_by: { disabled: true, pending: false, ready_for_approval: false } }),
    );
    // no owner-state oracle: without the nonce the response is the nonce refusal, and a body
    // validation failure is the same 400 an active owner's job gets
    expect((await good(JSON.stringify({ nonce: 'wrong' }))).status).toBe(401);
    expect((await good('not json')).status).toBe(400);
  });

  test('an active owner exchanges as before', async () => {
    rows.set(
      JOB_ID,
      converterRow({ invoked_by: { disabled: false, pending: false, ready_for_approval: false } }),
    );
    expect((await good()).status).toBe(200);
  });

  test('a wider upload prefix requested → 403', async () => {
    const wider = [{ type: 'upload', cdn: CDN, key_prefix: 'other/', actions: ['stage'] }];
    const response = await good(JSON.stringify({ authorization_details: wider }));
    expect(response.status).toBe(403);
    expect(touch).not.toHaveBeenCalled();
  });

  test('another job requested → 403', async () => {
    const other = [{ type: 'job', id: 'another-job', actions: ['update'] }];
    expect((await good(JSON.stringify({ authorization_details: other }))).status).toBe(403);
  });

  test('a body that is not JSON, not an object, or a bad detail list → 400', async () => {
    for (const body of [
      'not json',
      '[]',
      '"x"',
      JSON.stringify({ authorization_details: 'all' }),
      JSON.stringify({ authorization_details: [{ type: 'job' }] }),
    ]) {
      expect((await good(body)).status, body).toBe(400);
    }
  });

  test('a body over 16 KiB → 413, whatever the payload limit mode', async () => {
    const big = JSON.stringify({ authorization_details: [], pad: 'x'.repeat(17 * 1024) });
    expect((await good(big)).status).toBe(413);
  });

  test('no api.machineTokens → 500, logged as a config error', async () => {
    const noKeys = config({ machineTokens: undefined });
    const response = await exchange(request({ token: await identity.token() }), {
      config: noKeys,
    });
    expect(response.status).toBe(500);
    expect(logged()).toContain('[token-exchange]');
  });

  test('an invalid api.platformIdentity → 500, logged with the path only', async () => {
    const bad = testConfig({
      api: { platformIdentity: identityConfig({ jwksUri: 'http://keys.example/certs' }) } as any,
    });
    const response = await exchange(request({ token: await identity.token() }), { config: bad });
    expect(response.status).toBe(500);
    expect(logged()).toContain('api.platformIdentity.jwksUri');
  });

  test('refusals log the job id, the step and the failure, never the identity token', async () => {
    const idToken = await identity.token({ email: 'other@p.iam.gserviceaccount.com' });
    await exchange(request({ token: idToken }));
    const lines = logged();
    expect(lines).toContain('[token-exchange] refused');
    expect(lines).toContain(JOB_ID);
    expect(lines).toContain('not_allowed');
    expect(lines).not.toContain(idToken);
    expect(lines).not.toContain('eyJ');
  });
});

describe('handleTokenExchange: the default job lookup', () => {
  test('reads id, type, status, token_version, invoker and token_details only', async () => {
    prismaFindUnique.mockResolvedValue(converterRow());
    const response = await handleTokenExchange(request({ token: await identity.token() }), JOB_ID, {
      config: config(),
      extensionJobs: [],
      keys,
      touch,
    });
    expect(response.status).toBe(200);
    expect(prismaFindUnique).toHaveBeenCalledWith({
      where: { id: JOB_ID },
      select: {
        id: true,
        job_type: true,
        status: true,
        token_version: true,
        invoked_by_id: true,
        invoked_by: { select: { disabled: true, pending: true, ready_for_approval: true } },
        token_details: true,
      },
    });
  });
});

/**
 * An exchange is counted twice once the identity verified (group exchangeToken): by the
 * worker's `sub` (workload) and by the job; either over its limit refuses with 429. An identity
 * that does not verify is not counted. Off by default.
 */
describe('handleTokenExchange: rate limit', () => {
  const limited = (exchangeToken: Record<string, number>) =>
    config({ jobsApiLimits: { rateLimit: { mode: 'enforce', limits: { exchangeToken } } } });

  async function withStore(cfg: AppConfig, store: InstanceType<typeof MemoryRateLimitStore>) {
    return handleTokenExchange(request({ token: await identity.token() }), JOB_ID, {
      config: cfg,
      extensionJobs: [],
      keys,
      findJob: async (id) => structuredClone(rows.get(id) ?? null),
      touch,
      rateLimitStore: store,
    });
  }

  test('the second exchange for a job in a window → 429', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = limited({ job: 1, workload: 100 });
    expect((await withStore(cfg, store)).status).toBe(200);
    const refused = await withStore(cfg, store);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBeTruthy();
  });

  test('the workload limit counts every job the worker exchanges for', async () => {
    const store = new MemoryRateLimitStore();
    const cfg = limited({ job: 100, workload: 1 });
    expect((await withStore(cfg, store)).status).toBe(200);
    expect((await withStore(cfg, store)).status).toBe(429);
  });

  test('a bad identity is not counted', async () => {
    const store = new MemoryRateLimitStore();
    const hit = vi.spyOn(store, 'hit');
    await handleTokenExchange(request({ token: 'garbage' }), JOB_ID, {
      config: limited({ job: 1 }),
      extensionJobs: [],
      keys,
      rateLimitStore: store,
    });
    expect(hit).not.toHaveBeenCalled();
  });
});
