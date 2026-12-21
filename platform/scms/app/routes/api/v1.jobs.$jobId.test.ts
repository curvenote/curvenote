/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET and PATCH /v1/jobs/:jobId: route wiring for the handshake route guard and for
 * who may read and update a job.
 *
 * The wrapper is mocked with a plain context object, so these tests only prove the route's
 * wiring: which option it passes to `withContext`, and that it binds a handshake to the loaded
 * job (`assertHandshakeBoundToJob`, the real helper from the built package). How a real signed
 * token becomes that context is proven in
 * packages/scms-server/tests/auth/withContextHandshake.test.ts.
 *
 * `jobs.dbGetJobForAccess`, `jobs.canReadJob` and `jobs.canUpdateJob` are mocked here by
 * a small stand-in for the access truth table, which is proven with real tokens through the real
 * `withContext` in packages/scms-server/tests/jobs/jobAccess.test.ts. These tests prove
 * which status the route returns for each answer, that refusals happen before anything is read or
 * written, and the response headers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JobStatus, SiteRole, SystemRole } from '@curvenote/scms-db';
import { makeUser, routeCtx, users, type FixtureUser } from '@curvenote/scms-server/testing';
import { error404 } from '@curvenote/scms-core';

const withContext = vi.fn();
const jobsGet = vi.fn();
const jobsUpdate = vi.fn();
const dbGetJobForAccess = vi.fn();
const canReadJob = vi.fn();
const canUpdateJob = vi.fn();
const enqueueAndDispatchJob = vi.fn();
// The payload-capped reader and the message cap, observed; the reader reads as
// ensureJsonBodyFromMethod does (its own rules are tested in scms-server tests/limits)
const readLimitedJsonBody = vi.fn();
const checkMessageLength = vi.fn();
// The rate limiter, observed
const enforceRateLimit = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withContext,
    enqueueAndDispatchJob,
    readLimitedJsonBody,
    checkMessageLength,
    enforceRateLimit,
    registerExtensionJobs: vi.fn(() => []),
    jobs: {
      ...actual.jobs,
      get: jobsGet,
      update: jobsUpdate,
      dbGetJobForAccess,
      canReadJob,
      canUpdateJob,
    },
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { ensureJsonBodyFromMethod: realEnsureJsonBody } = (await vi.importActual(
  '@curvenote/scms-server',
)) as { ensureJsonBodyFromMethod: (request: Request, methods: string[]) => Promise<unknown> };

beforeEach(() => {
  readLimitedJsonBody.mockImplementation(async (request: Request, opts: { methods: string[] }) =>
    realEnsureJsonBody(request, opts.methods),
  );
  checkMessageLength.mockImplementation(() => undefined);
  enforceRateLimit.mockImplementation(async () => undefined);
});

const { loader, action } = await import('./v1.jobs.$jobId');
const { action: createJob } = await import('./v1.jobs');

type Row = Record<string, any>;

/**
 * Job rows the access tests read and write. `jobs.get` returns the DTO (no owner, as the real
 * one); `jobs.dbGetJobForAccess` returns the access row. For the handshake guard tests, which set
 * `jobs.get` directly, the access row is derived from the job `jobs.get` would return.
 */
const store = new Map<string, Row>();

function dtoOf(row: Row) {
  return {
    id: row.id,
    job_type: row.job_type,
    status: row.status,
    date_created: row.date_created,
    date_modified: row.date_modified,
    payload: row.payload,
    results: row.results,
    messages: row.messages,
    links: { self: `http://localhost/v1/jobs/${row.id}` },
  };
}

async function accessRowFor(jobId: string) {
  const row = store.get(jobId);
  if (row) {
    const { id, job_type, invoked_by_id, payload, status } = row;
    return { id, job_type, invoked_by_id, payload, status };
  }
  const impl = jobsGet.getMockImplementation();
  if (!impl) return null;
  try {
    const job = await impl(undefined, jobId);
    if (!job) return null;
    return {
      id: job.id,
      job_type: job.job_type,
      invoked_by_id: null,
      payload: job.payload ?? {},
      status: job.status,
    };
  } catch {
    return null;
  }
}

/** Which site a job belongs to, as the database link (version job_id / submission_version_id) says. */
const siteOfJob = new Map<string, string>();

/** A job token: its grants alone decide, as scms-server/tests/jobs/jobAccess.jobToken.test.ts. */
function jobTokenHolds(ctx: Row, scope: string, jobId: string) {
  return (ctx.$jobPrincipal?.grants ?? []).some(
    (g: Row) => g.scope === scope && g.resource.kind === 'job' && g.resource.id === jobId,
  );
}

/**
 * Stand-in for the truth table in scms-server/tests/jobs/jobAccess.test.ts: a handshake only for
 * its own job; a user (not disabled or pending) when owner, system:admin, or holding
 * site:submissions:read on the job's site.
 */
function fakeCanReadJob(ctx: Row, job: Row) {
  if (ctx.authorized?.job) return jobTokenHolds(ctx, 'job:read', job.id);
  if (ctx.authorized?.handshake) return ctx.claims?.handshake?.jobId === job.id;
  const user = ctx.user;
  if (!user || user.disabled || user.pending) return false;
  if (job.invoked_by_id && user.id === job.invoked_by_id) return true;
  if ((ctx.scopes ?? []).includes('system:admin')) return true;
  const siteName = siteOfJob.get(job.id);
  return !!siteName && (ctx.scopes ?? []).includes(`site:submissions:read:${siteName}`);
}

/** Stand-in: a handshake only for its own job; system:admin; the owner of a CLI_CHECK job. */
function fakeCanUpdateJob(ctx: Row, job: Row) {
  if (ctx.authorized?.job) return jobTokenHolds(ctx, 'job:update', job.id);
  if (ctx.authorized?.handshake) return ctx.claims?.handshake?.jobId === job.id;
  const user = ctx.user;
  if (!user || user.disabled || user.pending) return false;
  if ((ctx.scopes ?? []).includes('system:admin')) return true;
  return !!job.invoked_by_id && user.id === job.invoked_by_id && job.job_type === 'CLI_CHECK';
}

const JOB_ID = 'job-1';

function jobRow(job_type: string) {
  return { id: JOB_ID, job_type, status: JobStatus.RUNNING, messages: [], results: {} };
}

function args(method: 'GET' | 'PATCH', jobId = JOB_ID) {
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
  if (method === 'PATCH') init.body = JSON.stringify({ status: JobStatus.RUNNING });
  return {
    params: { jobId },
    request: new Request(`http://localhost/v1/jobs/${jobId}`, init),
  } as never;
}

/**
 * A context as the real withContext leaves it after verifying a job handshake: on an opted-in
 * route the user is the service account (system:admin).
 */
function handshakeCtx(
  request: Request,
  audience: string,
  opts: { jobId?: string; mode?: 'off' | 'log' | 'enforce' } = {},
) {
  return routeCtx({
    request,
    user: users.serviceAccount(),
    handshake: { jobId: opts.jobId ?? JOB_ID, jobType: audience },
    config: { api: { handshakeRouteGuard: opts.mode ?? 'enforce' } },
  });
}

describe('/v1/jobs/:jobId handshake route guard wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    siteOfJob.clear();
    jobsGet.mockResolvedValue(jobRow('CONVERTER_TASK'));
    jobsUpdate.mockImplementation(async (_ctx, id, data) => ({ id, ...data }));
    dbGetJobForAccess.mockImplementation(accessRowFor);
    canReadJob.mockImplementation(async (ctx, job) => fakeCanReadJob(ctx, job));
    canUpdateJob.mockImplementation((ctx, job) => fakeCanUpdateJob(ctx, job));
  });

  it('loader calls withContext with { allowJobHandshake: true }', async () => {
    const a = args('GET') as any;
    withContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK'));
    await loader(a);
    expect(withContext).toHaveBeenCalledWith(
      a,
      expect.objectContaining({ allowJobHandshake: true }),
    );
  });

  it('action calls withContext with { allowJobHandshake: true }', async () => {
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK'));
    await action(a);
    expect(withContext).toHaveBeenCalledWith(
      a,
      expect.objectContaining({ allowJobHandshake: true }),
    );
  });

  it('action refuses a handshake whose audience is not the job type under enforce (401), without updating the job', async () => {
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(handshakeCtx(a.request, 'CHECK'));
    await expect(action(a)).rejects.toMatchObject({ status: 401 });
    expect(jobsUpdate).not.toHaveBeenCalled();
  });

  it('action accepts a handshake whose audience is the job type (200): converter, Proofig, PMC and extension workers still work', async () => {
    for (const jobType of [
      'CONVERTER_TASK',
      'PROOFIG_PERSIST_PDF',
      'PMC_DEPOSIT_FTP',
      'FOUNDRY_INGEST',
      'CHECK',
    ]) {
      vi.clearAllMocks();
      jobsGet.mockResolvedValue(jobRow(jobType));
      jobsUpdate.mockImplementation(async (_ctx, id, data) => ({ id, ...data }));
      const a = args('PATCH') as any;
      withContext.mockResolvedValue(handshakeCtx(a.request, jobType));
      const response = await action(a);
      expect(response.status, jobType).toBe(200);
      expect(jobsUpdate, jobType).toHaveBeenCalledOnce();
    }
  });

  it('action still refuses a handshake for another job id (401)', async () => {
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK', { jobId: 'job-2' }));
    await expect(action(a)).rejects.toMatchObject({ status: 401 });
    expect(jobsUpdate).not.toHaveBeenCalled();
  });

  describe('the token jobId is compared with the URL before the job is loaded', () => {
    it.each(['off', 'log', 'enforce'] as const)(
      'token for job J against another existing job → 401, job not loaded (mode: %s)',
      async (mode) => {
        const a = args('PATCH', JOB_ID) as any;
        withContext.mockResolvedValue(
          handshakeCtx(a.request, 'CONVERTER_TASK', { jobId: 'job-J', mode }),
        );
        await expect(action(a)).rejects.toMatchObject({ status: 401 });
        expect(jobsGet).not.toHaveBeenCalled();
        expect(jobsUpdate).not.toHaveBeenCalled();
      },
    );

    it.each(['off', 'log', 'enforce'] as const)(
      'token for job J against a non-existent id → 401, not 404 (mode: %s)',
      async (mode) => {
        jobsGet.mockRejectedValue(error404());
        const a = args('PATCH', 'no-such-job') as any;
        withContext.mockResolvedValue(
          handshakeCtx(a.request, 'CONVERTER_TASK', { jobId: 'job-J', mode }),
        );
        await expect(action(a)).rejects.toMatchObject({ status: 401 });
        expect(jobsGet).not.toHaveBeenCalled();
        expect(jobsUpdate).not.toHaveBeenCalled();
      },
    );

    it('token for its own job id that does not exist → 404', async () => {
      jobsGet.mockRejectedValue(error404());
      const a = args('PATCH', 'no-such-job') as any;
      withContext.mockResolvedValue(
        handshakeCtx(a.request, 'CONVERTER_TASK', { jobId: 'no-such-job' }),
      );
      await expect(action(a)).rejects.toMatchObject({ status: 404 });
      expect(jobsGet).toHaveBeenCalledWith(expect.anything(), 'no-such-job');
      expect(jobsUpdate).not.toHaveBeenCalled();
    });

    it('aud is still checked against the job type after the load (401 under enforce)', async () => {
      const a = args('PATCH') as any;
      withContext.mockResolvedValue(handshakeCtx(a.request, 'CHECK', { jobId: JOB_ID }));
      await expect(action(a)).rejects.toMatchObject({ status: 401 });
      expect(jobsGet).toHaveBeenCalledOnce();
      expect(jobsUpdate).not.toHaveBeenCalled();
    });
  });
});

describe('who may read and update a job through /v1/jobs/:jobId', () => {
  const OWNER = 'owner-1';
  const SITE = 'test-site';
  const WORKER_JOB_TYPES = [
    'CONVERTER_TASK',
    'PROOFIG_PERSIST_PDF',
    'PMC_DEPOSIT_FTP',
    'FOUNDRY_INGEST',
    'CHECK',
  ];

  function addJob(
    id: string,
    job_type: string,
    opts: { status?: string; invoked_by_id?: string | null; payload?: Row; siteName?: string } = {},
  ) {
    const row = {
      id,
      job_type,
      status: opts.status ?? JobStatus.RUNNING,
      invoked_by_id: opts.invoked_by_id === undefined ? OWNER : opts.invoked_by_id,
      payload: opts.payload ?? { secret: 'payload' },
      results: { secret: 'results' },
      messages: ['a message'],
      date_created: '2026-11-13T00:00:00.000Z',
      date_modified: '2026-11-13T00:00:00.000Z',
    };
    store.set(id, row);
    if (opts.siteName) siteOfJob.set(id, opts.siteName);
    return row;
  }

  function user(
    id: string,
    opts: { disabled?: boolean; pending?: boolean; ready_for_approval?: boolean } = {},
  ) {
    return makeUser({
      id,
      disabled: opts.disabled,
      pending: opts.pending,
      ready_for_approval: opts.ready_for_approval,
    });
  }

  /** A system admin. */
  function admin() {
    return makeUser({ id: 'admin', system_role: SystemRole.ADMIN });
  }

  /** Site staff: a member of the job's site, so holding site:submissions:read on it. */
  function siteStaff() {
    return makeUser({
      id: 'staff',
      site_roles: [{ site: { id: 'site-test', name: SITE }, role: SiteRole.MEMBER }],
    });
  }

  function anonymousCtx(request: Request) {
    return routeCtx({ request });
  }

  /** A user API token (the CLI): withContext sets `authorized.curvenote`. */
  function tokenCtx(request: Request, u: FixtureUser) {
    return routeCtx({ request, user: u, curvenote: true });
  }

  /** A browser session cookie. */
  function cookieCtx(request: Request, u: FixtureUser) {
    return routeCtx({ request, user: u });
  }

  /** A worker's job handshake: on an opted-in route the user is the service account (system:admin). */
  function workerCtx(request: Request, jobType: string, jobId: string) {
    return handshakeCtx(request, jobType, { jobId });
  }

  function getArgs(jobId: string, headers: Record<string, string> = {}) {
    return {
      params: { jobId },
      request: new Request(`http://localhost/v1/jobs/${jobId}`, { method: 'GET', headers }),
    } as any;
  }

  /** The request `patchUpdateCliCheckJob` (in the curvenote CLI) sends. */
  function patchArgs(jobId: string, body: Row, headers: Record<string, string> = {}) {
    return {
      params: { jobId },
      request: new Request(`http://localhost/v1/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      }),
    } as any;
  }

  const bearer = { Authorization: 'Bearer a-user-api-token' };
  const cookie = { Cookie: 'session=abc' };

  async function thrownStatus(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (err) {
      if (err instanceof Response) return err.status;
      throw err;
    }
    return 200;
  }

  beforeEach(() => {
    store.clear();
    siteOfJob.clear();
    vi.clearAllMocks();
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      const row = store.get(id);
      if (!row) throw error404();
      return dtoOf(row);
    });
    jobsUpdate.mockImplementation(async (_ctx, id: string, data: Row) => {
      const row = store.get(id)!;
      row.status = data.status;
      if (data.message) row.messages = [...row.messages, data.message];
      if (data.results) row.results = { ...row.results, ...data.results };
      return dtoOf(row);
    });
    dbGetJobForAccess.mockImplementation(accessRowFor);
    canReadJob.mockImplementation(async (ctx, job) => fakeCanReadJob(ctx, job));
    canUpdateJob.mockImplementation((ctx, job) => fakeCanUpdateJob(ctx, job));
  });

  describe('GET', () => {
    it('GET by anonymous is 401, and no lookup is made', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      const a = getArgs(JOB_ID);
      withContext.mockResolvedValue(anonymousCtx(a.request));
      expect(await thrownStatus(loader(a))).toBe(401);
      expect(jobsGet).not.toHaveBeenCalled();
      expect(dbGetJobForAccess).not.toHaveBeenCalled();
    });

    it('GET by anonymous for an id that does not exist is 401, not 404', async () => {
      const a = getArgs('no-such-job');
      withContext.mockResolvedValue(anonymousCtx(a.request));
      expect(await thrownStatus(loader(a))).toBe(401);
    });

    it('GET by another user is 403', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      for (const ctxFor of [tokenCtx, cookieCtx]) {
        const a = getArgs(JOB_ID, bearer);
        withContext.mockResolvedValue(ctxFor(a.request, user('someone-else')));
        expect(await thrownStatus(loader(a))).toBe(403);
      }
    });

    it('GET by a disabled or pending user is 401', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      for (const u of [user(OWNER, { disabled: true }), user(OWNER, { pending: true })]) {
        const a = getArgs(JOB_ID, cookie);
        withContext.mockResolvedValue(cookieCtx(a.request, u));
        expect(await thrownStatus(loader(a))).toBe(401);
      }
    });

    it('a job token for another job cannot read this one (401)', async () => {
      addJob(JOB_ID, 'CONVERTER_TASK');
      addJob('job-2', 'CONVERTER_TASK');
      const a = getArgs(JOB_ID, bearer);
      withContext.mockResolvedValue(workerCtx(a.request, 'CONVERTER_TASK', 'job-2'));
      expect(await thrownStatus(loader(a))).toBe(401);
    });

    it('GET sends no Access-Control-Allow-Origin', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      const a = getArgs(JOB_ID, cookie);
      withContext.mockResolvedValue(cookieCtx(a.request, user(OWNER)));
      const response = await loader(a);
      expect(response.status).toBe(200);
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });

    it('legitimate caller: the job owner reads it (200 with payload)', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      const a = getArgs(JOB_ID, cookie);
      withContext.mockResolvedValue(cookieCtx(a.request, user(OWNER)));
      const response = await loader(a);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: JOB_ID, payload: { secret: 'payload' } });
    });

    it('legitimate caller: a system admin reads any job (200 with payload)', async () => {
      addJob(JOB_ID, 'CONVERTER_TASK', { invoked_by_id: null });
      const a = getArgs(JOB_ID, bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, admin()));
      const response = await loader(a);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: JOB_ID, payload: { secret: 'payload' } });
    });

    it('legitimate caller: site staff poll a transition job another staff member started (the inbox poller: cookie, same origin, status and messages)', async () => {
      addJob(JOB_ID, 'DEPOSIT_TASK', {
        invoked_by_id: 'staff-who-started-it',
        status: JobStatus.RUNNING,
        payload: { submission_version_id: 'sv-1' },
        siteName: SITE,
      });
      const a = getArgs(JOB_ID, cookie);
      withContext.mockResolvedValue(cookieCtx(a.request, siteStaff()));
      const response = await loader(a);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        id: JOB_ID,
        status: JobStatus.RUNNING,
        messages: ['a message'],
        payload: { submission_version_id: 'sv-1' },
      });
    });

    it.each(WORKER_JOB_TYPES)(
      'legitimate caller: a job handshake reads its own job (200 with payload): %s',
      async (jobType) => {
        addJob(JOB_ID, jobType, { invoked_by_id: null });
        const a = getArgs(JOB_ID, bearer);
        withContext.mockResolvedValue(workerCtx(a.request, jobType, JOB_ID));
        const response = await loader(a);
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ id: JOB_ID, payload: { secret: 'payload' } });
      },
    );

    it('GET by a reader for an id that does not exist is 404', async () => {
      const a = getArgs('no-such-job', bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, admin()));
      expect(await thrownStatus(loader(a))).toBe(404);
    });
  });

  describe('PATCH', () => {
    it('PATCH by another user is 403, and the job is not updated', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED }, bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, user('someone-else')));
      expect(await thrownStatus(action(a))).toBe(403);
      expect(jobsUpdate).not.toHaveBeenCalled();
    });

    it('PATCH by anonymous is 401', async () => {
      addJob(JOB_ID, 'CLI_CHECK');
      const a = patchArgs(JOB_ID, { status: JobStatus.RUNNING });
      withContext.mockResolvedValue(anonymousCtx(a.request));
      expect(await thrownStatus(action(a))).toBe(401);
      expect(jobsUpdate).not.toHaveBeenCalled();
    });

    it('the owner of a CONVERTER_TASK job cannot PATCH it (403); only CLI-tracked jobs are owner-updated', async () => {
      addJob(JOB_ID, 'CONVERTER_TASK');
      const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED }, bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
      expect(await thrownStatus(action(a))).toBe(403);
      expect(jobsUpdate).not.toHaveBeenCalled();
    });

    it('CLI flow: owner creates, then PATCHes a CLI_CHECK job RUNNING, RUNNING, COMPLETED (200 each)', async () => {
      // POST /v1/jobs as `postNewCliCheckJob` sends it
      enqueueAndDispatchJob.mockImplementation(async (params: Row) => {
        addJob(params.job_id, params.job_type, {
          invoked_by_id: params.invoked_by_id,
          payload: params.payload,
          status: JobStatus.QUEUED,
        });
        return { job_id: params.job_id, job_type: params.job_type, status: 'DISPATCHED' };
      });
      const createRequest = new Request('http://localhost/v1/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...bearer },
        body: JSON.stringify({
          job_type: 'CLI_CHECK',
          payload: { journal: SITE, key: 'my-key', source: { repo: 'github.com/a/b' } },
          results: {},
        }),
      });
      withContext.mockResolvedValue(tokenCtx(createRequest, user(OWNER)));
      const created = await createJob({ request: createRequest, params: {} } as any);
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      expect(store.get(id)?.invoked_by_id).toBe(OWNER);

      // Then the three PATCHes `curvenote submit` makes (submit.ts)
      for (const [status, message] of [
        [JobStatus.RUNNING, 'Uploading work files to cdn'],
        [JobStatus.RUNNING, 'Checking submission'],
        [JobStatus.COMPLETED, 'Submission completed'],
      ]) {
        const a = patchArgs(id, { status, message, results: {} }, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
        const response = await action(a);
        expect(response.status, `${status} ${message}`).toBe(200);
      }
      expect(jobsUpdate).toHaveBeenCalledTimes(3);
      expect(store.get(id)?.status).toBe(JobStatus.COMPLETED);
    });

    it('CLI failure path: the owner PATCHes its CLI_CHECK job FAILED (200)', async () => {
      addJob(JOB_ID, 'CLI_CHECK', { status: JobStatus.RUNNING });
      const a = patchArgs(
        JOB_ID,
        { status: JobStatus.FAILED, message: 'Submission from CLI failed', results: {} },
        bearer,
      );
      withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
      const response = await action(a);
      expect(response.status).toBe(200);
      expect(jobsUpdate).toHaveBeenCalledOnce();
    });

    it('legitimate caller: a system admin PATCHes any job (200)', async () => {
      addJob(JOB_ID, 'CONVERTER_TASK', { invoked_by_id: null });
      const a = patchArgs(JOB_ID, { status: JobStatus.FAILED }, bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, admin()));
      const response = await action(a);
      expect(response.status).toBe(200);
      expect(jobsUpdate).toHaveBeenCalledOnce();
    });

    describe.each(WORKER_JOB_TYPES)('worker handshake, %s', (jobType) => {
      it.each([JobStatus.QUEUED, JobStatus.RUNNING])(
        'legitimate caller: the job’s own handshake PATCHes it while %s (200)',
        async (status) => {
          addJob(JOB_ID, jobType, { status, invoked_by_id: null });
          const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED, results: { ok: true } });
          withContext.mockResolvedValue(workerCtx(a.request, jobType, JOB_ID));
          const response = await action(a);
          expect(response.status).toBe(200);
          expect(jobsUpdate).toHaveBeenCalledOnce();
        },
      );
    });

    it.each([
      JobStatus.SCHEDULED,
      JobStatus.BLOCKED,
      JobStatus.CANCELLED,
      JobStatus.COMPLETED,
      JobStatus.FAILED,
    ])(
      'a job’s own handshake cannot update it while %s (refused; jobs.update, so onJobTerminal and dependents, never runs)',
      async (status) => {
        addJob(JOB_ID, 'CONVERTER_TASK', { status, invoked_by_id: null });
        const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED, results: { ok: true } });
        withContext.mockResolvedValue(workerCtx(a.request, 'CONVERTER_TASK', JOB_ID));
        const code = await thrownStatus(action(a));
        expect(code).toBeGreaterThanOrEqual(400);
        expect(code).toBeLessThan(500);
        expect(jobsUpdate).not.toHaveBeenCalled();
        expect(store.get(JOB_ID)?.status).toBe(status);
      },
    );

    it('CANCELLED is final (400 "Cannot update CANCELLED job"; jobs.update not called)', async () => {
      addJob(JOB_ID, 'CONVERTER_TASK', { status: JobStatus.CANCELLED, invoked_by_id: null });
      const a = patchArgs(JOB_ID, { status: JobStatus.RUNNING }, bearer);
      withContext.mockResolvedValue(tokenCtx(a.request, admin()));
      let thrown: unknown;
      try {
        await action(a);
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(400);
      expect((thrown as Response).statusText).toBe('Cannot update CANCELLED job');
      expect(jobsUpdate).not.toHaveBeenCalled();
    });

    it('a legacy handshake PATCH on a FAILED (reaped) job is 400 Cannot update FAILED job', async () => {
      // The stale job reaper fails a RUNNING job; a worker that comes back late is refused
      addJob(JOB_ID, 'CONVERTER_TASK', { status: JobStatus.FAILED, invoked_by_id: null });
      const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED, results: { ok: true } });
      withContext.mockResolvedValue(workerCtx(a.request, 'CONVERTER_TASK', JOB_ID));
      let thrown: unknown;
      try {
        await action(a);
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(400);
      expect((thrown as Response).statusText).toBe('Cannot update FAILED job');
      expect(jobsUpdate).not.toHaveBeenCalled();
      expect(store.get(JOB_ID)?.status).toBe(JobStatus.FAILED);
    });

    it.each([JobStatus.COMPLETED, JobStatus.FAILED])(
      '%s is still final (400; jobs.update not called)',
      async (status) => {
        addJob(JOB_ID, 'CONVERTER_TASK', { status, invoked_by_id: null });
        const a = patchArgs(JOB_ID, { status: JobStatus.RUNNING }, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, admin()));
        expect(await thrownStatus(action(a))).toBe(400);
        expect(jobsUpdate).not.toHaveBeenCalled();
      },
    );
  });

  describe('refusal order, conditional writes and the audience log', () => {
    const FINAL = [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED];
    const flagged = [
      ['disabled', user(OWNER, { disabled: true })],
      ['pending', user(OWNER, { pending: true })],
      ['not yet approved', user(OWNER, { ready_for_approval: true })],
    ] as const;

    describe('3: a disabled, pending or not-yet-approved user gets 401 before any lookup', () => {
      it.each(flagged)(
        'GET by a %s user: 401 for an existing id and a missing one, nothing looked up',
        async (_, u) => {
          addJob(JOB_ID, 'CLI_CHECK');
          for (const jobId of [JOB_ID, 'no-such-job']) {
            for (const ctxFor of [tokenCtx, cookieCtx]) {
              const a = getArgs(jobId, bearer);
              withContext.mockResolvedValue(ctxFor(a.request, u));
              expect(await thrownStatus(loader(a)), jobId).toBe(401);
            }
          }
          expect(dbGetJobForAccess).not.toHaveBeenCalled();
          expect(jobsGet).not.toHaveBeenCalled();
        },
      );

      it.each(flagged)(
        'PATCH by a %s user (user token): 401 for an existing id and a missing one, nothing looked up or written',
        async (_, u) => {
          addJob(JOB_ID, 'CLI_CHECK');
          for (const jobId of [JOB_ID, 'no-such-job']) {
            const a = patchArgs(jobId, { status: JobStatus.COMPLETED }, bearer);
            withContext.mockResolvedValue(tokenCtx(a.request, u));
            expect(await thrownStatus(action(a)), jobId).toBe(401);
          }
          expect(dbGetJobForAccess).not.toHaveBeenCalled();
          expect(jobsGet).not.toHaveBeenCalled();
          expect(jobsUpdate).not.toHaveBeenCalled();
        },
      );
    });

    describe('access before work', () => {
      it('GET: the DTO is built (and anything in it signed) only for a reader; refused callers never reach jobs.get', async () => {
        addJob(JOB_ID, 'CLI_CHECK');
        const a = getArgs(JOB_ID, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, user('someone-else')));
        expect(await thrownStatus(loader(a))).toBe(403);
        expect(dbGetJobForAccess).toHaveBeenCalledOnce();
        expect(jobsGet).not.toHaveBeenCalled();
      });

      it('PATCH: the access row is loaded first, and a refused user never reaches jobs.get', async () => {
        addJob(JOB_ID, 'CLI_CHECK');
        addJob('job-conv', 'CONVERTER_TASK');
        for (const [jobId, who] of [
          [JOB_ID, 'someone-else'],
          ['job-conv', OWNER],
        ]) {
          const a = patchArgs(jobId, { status: JobStatus.COMPLETED }, bearer);
          withContext.mockResolvedValue(tokenCtx(a.request, user(who)));
          expect(await thrownStatus(action(a)), jobId).toBe(403);
        }
        expect(dbGetJobForAccess).toHaveBeenCalledTimes(2);
        expect(jobsGet).not.toHaveBeenCalled();
        expect(jobsUpdate).not.toHaveBeenCalled();
      });

      it('PATCH: the final-status check uses the access row’s status', async () => {
        addJob(JOB_ID, 'CLI_CHECK', { status: JobStatus.RUNNING });
        dbGetJobForAccess.mockImplementation(async (id: string) => ({
          ...(await accessRowFor(id)),
          status: JobStatus.CANCELLED,
        }));
        const a = patchArgs(JOB_ID, { status: JobStatus.RUNNING }, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
        expect(await thrownStatus(action(a))).toBe(400);
        expect(jobsUpdate).not.toHaveBeenCalled();
      });
    });

    describe('the write is conditional on the status', () => {
      it('a user’s PATCH writes only while the job is not COMPLETED, FAILED or CANCELLED', async () => {
        addJob(JOB_ID, 'CLI_CHECK');
        const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED }, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
        expect((await action(a)).status).toBe(200);
        expect(jobsUpdate).toHaveBeenCalledOnce();
        const condition = jobsUpdate.mock.calls[0][4];
        expect([...condition.notIn].sort()).toEqual([...FINAL].sort());
        expect(condition.in).toBeUndefined();
      });

      it('a job’s own handshake writes only while the job is QUEUED or RUNNING', async () => {
        addJob(JOB_ID, 'CONVERTER_TASK', { invoked_by_id: null });
        const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED });
        withContext.mockResolvedValue(workerCtx(a.request, 'CONVERTER_TASK', JOB_ID));
        expect((await action(a)).status).toBe(200);
        const condition = jobsUpdate.mock.calls[0][4];
        expect([...condition.notIn].sort()).toEqual([...FINAL].sort());
        expect([...condition.in].sort()).toEqual([JobStatus.QUEUED, JobStatus.RUNNING].sort());
      });

      it('a job that became final after the route’s check: the conditional write’s 400 is the response', async () => {
        addJob(JOB_ID, 'CLI_CHECK');
        const { httpError } = await import('@curvenote/scms-core');
        jobsUpdate.mockRejectedValue(httpError(400, 'Cannot update CANCELLED job'));
        const a = patchArgs(JOB_ID, { status: JobStatus.COMPLETED }, bearer);
        withContext.mockResolvedValue(tokenCtx(a.request, user(OWNER)));
        let thrown: unknown;
        try {
          await action(a);
        } catch (err) {
          thrown = err;
        }
        expect((thrown as Response).status).toBe(400);
        expect((thrown as Response).statusText).toBe('Cannot update CANCELLED job');
      });
    });

    describe('one log line for an aud mismatch', () => {
      it('PATCH under log with a handshake minted for another job type writes one [handshake-route-guard] line (route check, then canUpdateJob)', async () => {
        const actual = (await vi.importActual('@curvenote/scms-server')) as Record<string, any>;
        canUpdateJob.mockImplementation(actual.jobs.canUpdateJob);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        try {
          addJob(JOB_ID, 'CONVERTER_TASK', { invoked_by_id: null });
          const a = patchArgs(JOB_ID, { status: JobStatus.RUNNING });
          withContext.mockResolvedValue({
            ...workerCtx(a.request, 'CONVERTER_TASK', JOB_ID),
            ...handshakeCtx(a.request, 'CHECK', { jobId: JOB_ID, mode: 'log' }),
          });
          expect((await action(a)).status).toBe(200);
          const lines = warn.mock.calls.filter(
            ([tag, detail]) =>
              tag === '[handshake-route-guard]' &&
              (detail as Row | undefined)?.violation === 'audience_mismatch',
          );
          expect(lines).toHaveLength(1);
        } finally {
          warn.mockRestore();
        }
      });
    });
  });
});

describe('a scoped job token on /v1/jobs/:jobId', () => {
  function addRow(id: string, job_type: string, status: string) {
    store.set(id, {
      id,
      job_type,
      status,
      invoked_by_id: 'owner-1',
      payload: {},
      results: {},
      messages: [],
      date_created: '2026-11-14T00:00:00.000Z',
      date_modified: '2026-11-14T00:00:00.000Z',
    });
  }

  /** A context as the real withContext leaves it after verifying a job token for `tokenJobId`. */
  function jobTokenCtx(request: Request, tokenJobId: string, jobType = 'CONVERTER_TASK') {
    return routeCtx({ request, job: { jobId: tokenJobId, jobType } });
  }

  async function thrown(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (err) {
      return err as Response;
    }
    throw new Error('expected the request to be refused');
  }

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    siteOfJob.clear();
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      const row = store.get(id);
      if (!row) throw error404();
      return dtoOf(row);
    });
    jobsUpdate.mockImplementation(async (_ctx, id: string, data: Row) => {
      const row = store.get(id)!;
      row.status = data.status;
      return dtoOf(row);
    });
    dbGetJobForAccess.mockImplementation(accessRowFor);
    canReadJob.mockImplementation(async (ctx, job) => fakeCanReadJob(ctx, job));
    canUpdateJob.mockImplementation((ctx, job) => fakeCanUpdateJob(ctx, job));
  });

  it('action passes allowJobToken (with the extension jobs); loader does not', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const patch = args('PATCH') as any;
    withContext.mockResolvedValue(jobTokenCtx(patch.request, JOB_ID));
    await action(patch);
    expect(withContext).toHaveBeenCalledWith(
      patch,
      expect.objectContaining({ allowJobHandshake: true, allowJobToken: true, extensionJobs: [] }),
    );

    withContext.mockReset();
    const get = args('GET') as any;
    withContext.mockResolvedValue(handshakeCtx(get.request, 'CONVERTER_TASK'));
    await loader(get);
    const [, opts] = withContext.mock.calls[0];
    expect(opts).toEqual({ allowJobHandshake: true });
    expect(opts).not.toHaveProperty('allowJobToken');
  });

  it('a job-token ctx for another job → 403 before jobs.dbGetJobForAccess is called', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, 'job-2'));
    const response = await thrown(action(a));
    expect(response.status).toBe(403);
    expect(dbGetJobForAccess).not.toHaveBeenCalled();
    expect(jobsGet).not.toHaveBeenCalled();
    expect(canUpdateJob).not.toHaveBeenCalled();
    expect(jobsUpdate).not.toHaveBeenCalled();
  });

  it('a job-token ctx for another job gets 403 whether or not the URL job exists', async () => {
    const a = args('PATCH', 'no-such-job') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, 'job-2'));
    expect((await thrown(action(a))).status).toBe(403);
    expect(dbGetJobForAccess).not.toHaveBeenCalled();
  });

  it('a job-token ctx for its own job id that does not exist → 404', async () => {
    const a = args('PATCH', 'no-such-job') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, 'no-such-job'));
    expect((await thrown(action(a))).status).toBe(404);
  });

  it('a job-token ctx updates a RUNNING job (200) with in: [QUEUED, RUNNING]', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, JOB_ID));
    const response = await action(a);
    expect(response.status).toBe(200);
    expect(jobsUpdate).toHaveBeenCalledOnce();
    const [ctxPassed, id, data, , condition] = jobsUpdate.mock.calls[0];
    expect(id).toBe(JOB_ID);
    expect(data).toEqual({ status: JobStatus.RUNNING });
    // onJobPatch is handed this context: it has no user
    expect(ctxPassed.user).toBeUndefined();
    expect([...condition.in].sort()).toEqual([JobStatus.QUEUED, JobStatus.RUNNING].sort());
    expect([...condition.notIn].sort()).toEqual(
      [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED].sort(),
    );
    // A job token is never checked against the job's type through jobs.get (the token binds it)
    expect(jobsGet).not.toHaveBeenCalled();
  });

  it('a job-token ctx updates a QUEUED job (200)', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.QUEUED);
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, JOB_ID));
    expect((await action(a)).status).toBe(200);
  });

  it.each([JobStatus.BLOCKED, JobStatus.SCHEDULED, JobStatus.COMPLETED, JobStatus.CANCELLED])(
    'a job-token ctx on a %s job → 400',
    async (status) => {
      addRow(JOB_ID, 'CONVERTER_TASK', status);
      const a = args('PATCH') as any;
      withContext.mockResolvedValue(jobTokenCtx(a.request, JOB_ID));
      const response = await thrown(action(a));
      expect(response.status).toBe(400);
      expect(response.statusText).toBe(`Cannot update ${status} job`);
      expect(jobsUpdate).not.toHaveBeenCalled();
    },
  );

  it('a job token without job:update on its own job → 403 before the lookup', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const a = args('PATCH') as any;
    withContext.mockResolvedValue(
      routeCtx({
        request: a.request,
        job: {
          jobId: JOB_ID,
          jobType: 'CONVERTER_TASK',
          details: [{ type: 'job', id: JOB_ID, actions: ['read'] }],
        },
      }),
    );
    expect((await thrown(action(a))).status).toBe(403);
    expect(dbGetJobForAccess).not.toHaveBeenCalled();
  });

  it('the loader refuses a job-token ctx (401): GET does not opt in', async () => {
    addRow(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const a = args('GET') as any;
    withContext.mockResolvedValue(jobTokenCtx(a.request, JOB_ID));
    expect((await thrown(loader(a))).status).toBe(401);
    expect(dbGetJobForAccess).not.toHaveBeenCalled();
  });
});

describe('payload limits on PATCH /v1/jobs/:jobId', () => {
  function put(id: string, job_type: string, status: string, invoked_by_id: string | null = null) {
    store.set(id, {
      id,
      job_type,
      status,
      invoked_by_id,
      payload: {},
      messages: [],
      results: {},
    });
  }

  function patch(body: Row) {
    return {
      params: { jobId: JOB_ID },
      request: new Request(`http://localhost/v1/jobs/${JOB_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    } as any;
  }

  async function statusOf(promise: Promise<unknown>) {
    try {
      return ((await promise) as Response).status;
    } catch (err) {
      if (err instanceof Response) return err.status;
      throw err;
    }
  }

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    siteOfJob.clear();
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      const row = store.get(id);
      if (!row) throw error404();
      return dtoOf(row);
    });
    jobsUpdate.mockImplementation(async (_ctx, id: string, data: Row) => ({ id, ...data }));
    dbGetJobForAccess.mockImplementation(accessRowFor);
    canReadJob.mockImplementation(async (ctx, job) => fakeCanReadJob(ctx, job));
    canUpdateJob.mockImplementation((ctx, job) => fakeCanUpdateJob(ctx, job));
    readLimitedJsonBody.mockImplementation(async (request: Request, opts: { methods: string[] }) =>
      realEnsureJsonBody(request, opts.methods),
    );
    checkMessageLength.mockImplementation(() => undefined);
  });

  it('PATCH reads with group updateJob and principal job for a handshake, user for a user', async () => {
    put(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const byHandshake = patch({ status: JobStatus.RUNNING });
    const handshake = handshakeCtx(byHandshake.request, 'CONVERTER_TASK');
    withContext.mockResolvedValueOnce(handshake);
    expect(await statusOf(action(byHandshake))).toBe(200);
    expect(readLimitedJsonBody).toHaveBeenLastCalledWith(byHandshake.request, {
      methods: ['PATCH'],
      group: 'updateJob',
      config: handshake.$config,
      principal: 'job',
    });

    const byJobToken = patch({ status: JobStatus.RUNNING });
    withContext.mockResolvedValueOnce(
      routeCtx({ request: byJobToken.request, job: { jobId: JOB_ID, jobType: 'CONVERTER_TASK' } }),
    );
    expect(await statusOf(action(byJobToken))).toBe(200);
    expect(readLimitedJsonBody.mock.lastCall?.[1]).toMatchObject({ principal: 'job' });

    const byAdmin = patch({ status: JobStatus.RUNNING });
    withContext.mockResolvedValueOnce(
      routeCtx({
        request: byAdmin.request,
        user: makeUser({ id: 'admin', system_role: SystemRole.ADMIN }),
        curvenote: true,
      }),
    );
    expect(await statusOf(action(byAdmin))).toBe(200);
    expect(readLimitedJsonBody.mock.lastCall?.[1]).toMatchObject({
      group: 'updateJob',
      principal: 'user',
    });
  });

  it('the body is read after the access check', async () => {
    put(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING, 'owner-1');
    // A user who may not update the job: 403, the reader never called
    const byStranger = patch({ status: JobStatus.RUNNING });
    withContext.mockResolvedValueOnce(
      routeCtx({
        request: byStranger.request,
        user: makeUser({ id: 'stranger' }),
        curvenote: true,
      }),
    );
    expect(await statusOf(action(byStranger))).toBe(403);
    // Anonymous: 401
    const byNobody = patch({ status: JobStatus.RUNNING });
    withContext.mockResolvedValueOnce(routeCtx({ request: byNobody.request }));
    expect(await statusOf(action(byNobody))).toBe(401);
    // A final job: 400 before the body
    put(JOB_ID, 'CONVERTER_TASK', JobStatus.FAILED);
    const late = patch({ status: JobStatus.COMPLETED });
    withContext.mockResolvedValueOnce(handshakeCtx(late.request, 'CONVERTER_TASK'));
    expect(await statusOf(action(late))).toBe(400);
    expect(readLimitedJsonBody).not.toHaveBeenCalled();
    expect(checkMessageLength).not.toHaveBeenCalled();
  });

  it('checkMessageLength runs on the validated message', async () => {
    put(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const a = patch({ status: JobStatus.RUNNING, message: 'converting page 3' });
    const ctx = handshakeCtx(a.request, 'CONVERTER_TASK');
    withContext.mockResolvedValueOnce(ctx);
    expect(await statusOf(action(a))).toBe(200);
    expect(checkMessageLength).toHaveBeenCalledWith('converting page 3', {
      config: ctx.$config,
      route: a.request,
      principal: 'job',
    });
    // An invalid body is refused by validate before the message is measured
    const invalid = patch({ status: 'NOT_A_STATUS', message: 'x' });
    withContext.mockResolvedValueOnce(handshakeCtx(invalid.request, 'CONVERTER_TASK'));
    checkMessageLength.mockClear();
    expect(await statusOf(action(invalid))).toBe(400);
    expect(checkMessageLength).not.toHaveBeenCalled();
  });

  it('a message refused by checkMessageLength (enforce) is 400 and nothing is written', async () => {
    put(JOB_ID, 'CONVERTER_TASK', JobStatus.RUNNING);
    const { httpError } = await import('@curvenote/scms-core');
    checkMessageLength.mockImplementationOnce(() => {
      throw httpError(400, 'message too long');
    });
    const a = patch({ status: JobStatus.RUNNING, message: 'm'.repeat(5000) });
    withContext.mockResolvedValueOnce(handshakeCtx(a.request, 'CONVERTER_TASK'));
    expect(await statusOf(action(a))).toBe(400);
    expect(jobsUpdate).not.toHaveBeenCalled();
  });
});

describe('the rate limit on PATCH /v1/jobs/:jobId', () => {
  function patch(jobId = JOB_ID) {
    return {
      params: { jobId },
      request: new Request(`http://localhost/v1/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: JobStatus.RUNNING }),
      }),
    } as any;
  }

  async function statusOf(promise: Promise<unknown>) {
    try {
      return ((await promise) as Response).status;
    } catch (err) {
      if (err instanceof Response) return err.status;
      throw err;
    }
  }

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    store.set(JOB_ID, {
      id: JOB_ID,
      job_type: 'CONVERTER_TASK',
      status: JobStatus.RUNNING,
      invoked_by_id: 'owner-1',
      payload: {},
      messages: [],
      results: {},
    });
    jobsGet.mockImplementation(async (_ctx, id: string) => {
      const row = store.get(id);
      if (!row) throw error404();
      return dtoOf(row);
    });
    jobsUpdate.mockImplementation(async (_ctx, id: string, data: Row) => ({ id, ...data }));
    dbGetJobForAccess.mockImplementation(accessRowFor);
    canUpdateJob.mockImplementation((ctx, job) => fakeCanUpdateJob(ctx, job));
    readLimitedJsonBody.mockImplementation(async (request: Request, opts: { methods: string[] }) =>
      realEnsureJsonBody(request, opts.methods),
    );
    checkMessageLength.mockImplementation(() => undefined);
    enforceRateLimit.mockImplementation(async () => undefined);
  });

  it('PATCH calls it with updateJob before the job is loaded and after assertHandshakeForJobId', async () => {
    const a = patch();
    const ctx = handshakeCtx(a.request, 'CONVERTER_TASK');
    withContext.mockResolvedValueOnce(ctx);
    expect(await statusOf(action(a))).toBe(200);
    expect(enforceRateLimit).toHaveBeenCalledOnce();
    expect(enforceRateLimit).toHaveBeenCalledWith(ctx.$config, a.request, 'updateJob', {
      kind: 'job',
      id: JOB_ID,
    });
    expect(enforceRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      jobsGet.mock.invocationCallOrder[0],
    );
    expect(enforceRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      dbGetJobForAccess.mock.invocationCallOrder[0],
    );
  });

  it('a handshake for another job gets 401 and is not counted', async () => {
    const a = patch();
    withContext.mockResolvedValueOnce(
      handshakeCtx(a.request, 'CONVERTER_TASK', { jobId: 'other' }),
    );
    expect(await statusOf(action(a))).toBe(401);
    expect(enforceRateLimit).not.toHaveBeenCalled();
  });

  it('a job token is counted by its job, a CLI user by user id; anonymous is not counted', async () => {
    const byJob = patch();
    withContext.mockResolvedValueOnce(
      routeCtx({ request: byJob.request, job: { jobId: JOB_ID, jobType: 'CONVERTER_TASK' } }),
    );
    await statusOf(action(byJob));
    expect(enforceRateLimit.mock.lastCall?.[3]).toEqual({ kind: 'job', id: JOB_ID });

    const byOwner = patch();
    withContext.mockResolvedValueOnce(
      routeCtx({ request: byOwner.request, user: makeUser({ id: 'owner-1' }), curvenote: true }),
    );
    await statusOf(action(byOwner));
    expect(enforceRateLimit.mock.lastCall?.[3]).toEqual({ kind: 'user', id: 'owner-1' });

    enforceRateLimit.mockClear();
    const byNobody = patch();
    withContext.mockResolvedValueOnce(routeCtx({ request: byNobody.request }));
    expect(await statusOf(action(byNobody))).toBe(401);
    expect(enforceRateLimit).not.toHaveBeenCalled();
  });

  it('a 429 from it is returned as is, and nothing is loaded or written', async () => {
    const { httpError } = await import('@curvenote/scms-core');
    enforceRateLimit.mockRejectedValueOnce(httpError(429, 'Too Many Requests'));
    const a = patch();
    withContext.mockResolvedValueOnce(handshakeCtx(a.request, 'CONVERTER_TASK'));
    expect(await statusOf(action(a))).toBe(429);
    expect(dbGetJobForAccess).not.toHaveBeenCalled();
    expect(jobsUpdate).not.toHaveBeenCalled();
  });
});
