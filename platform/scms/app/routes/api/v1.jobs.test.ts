/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { KnownJobTypes } from '@curvenote/scms-core';
import { makeUser, routeCtx, users } from '@curvenote/scms-server/testing';

const enqueueAndDispatchJob = vi.fn(async () => ({
  job_id: 'job-1',
  job_type: KnownJobTypes.CLI_CHECK,
  status: 'DISPATCHED' as const,
}));

const registerExtensionJobs = vi.fn((): { jobType: string }[] => []);

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    // A signed-in, active user as the real withContext leaves it (the route reads `authorized`)
    withContext: vi.fn(async () => routeCtx({ user: makeUser({ id: 'user-1' }), curvenote: true })),
    ensureJsonBodyFromMethod: vi.fn(async () => requestBody),
    // The route reads its body through the payload-capped reader
    readLimitedJsonBody: vi.fn(async () => requestBody),
    // The rate limiter, observed
    enforceRateLimit: vi.fn(async () => undefined),
    enqueueAndDispatchJob,
    registerExtensionJobs,
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

let requestBody: Record<string, unknown> = {
  job_type: KnownJobTypes.CLI_CHECK,
  payload: { work_version_id: 'wv-1' },
};

const { action } = await import('./v1.jobs');

function createRequest(): Request {
  return new Request('http://localhost/v1/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
}

describe('POST /v1/jobs action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestBody = {
      job_type: KnownJobTypes.CLI_CHECK,
      payload: { work_version_id: 'wv-1' },
    };
  });

  it('returns 400 when follow_on is present', async () => {
    requestBody = {
      ...requestBody,
      follow_on: {
        on_success: {
          job_type: KnownJobTypes.CHECK,
          payload: { work_version_id: 'wv-1' },
        },
      },
    };

    await expect(action({ request: createRequest() } as never)).rejects.toMatchObject({
      status: 400,
    });
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('returns 400 for other unknown top-level fields', async () => {
    requestBody = {
      ...requestBody,
      dependents: [
        {
          job_id: 'dep-1',
          job_type: KnownJobTypes.CHECK,
          payload: {},
          trigger_on: 'success',
        },
      ],
    };

    await expect(action({ request: createRequest() } as never)).rejects.toMatchObject({
      status: 400,
    });
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  // Only CLI_CHECK may be created over HTTP
  it('creates a CLI_CHECK job when the body matches the schema', async () => {
    const response = await action({ request: createRequest() } as never);

    expect(response.status).toBe(201);
    expect(enqueueAndDispatchJob).toHaveBeenCalledOnce();
  });

  // The schema knows every type an extension registers (an unknown type is 400), but no
  // extension type may be created over HTTP
  it('knows any job type an extension registers, and refuses to create it (403)', async () => {
    registerExtensionJobs.mockReturnValueOnce([{ jobType: 'EXTENSION_JOB' }]);
    requestBody = { job_type: 'EXTENSION_JOB', payload: {} };

    await expect(action({ request: createRequest() } as never)).rejects.toMatchObject({
      status: 403,
    });
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });
});

/**
 * Route wiring with `withContext` mocked by a plain context object shaped as the real one leaves
 * it. The same rules are proven end to end with real signed credentials, the real `withContext`
 * and the real enqueue functions in ./v1.jobs.create.test.ts.
 */
describe('POST /v1/jobs wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const LOG = { api: { handshakeRouteGuard: 'log' as const } };

  function userCtx(
    request: Request,
    flags: { disabled?: boolean; pending?: boolean; ready_for_approval?: boolean } = {},
  ) {
    return routeCtx({
      request,
      user: makeUser({ id: 'user-1', ...flags }),
      curvenote: true,
      config: LOG,
    });
  }

  /** A job handshake under `off` or `log` on a route that has not opted in: the service account. */
  function handshakeCtx(request: Request) {
    return routeCtx({
      request,
      user: users.serviceAccount(),
      handshake: { jobId: 'job-worker', jobType: 'CONVERTER_TASK' },
      config: LOG,
    });
  }

  async function thrownStatus(promise: Promise<unknown>) {
    try {
      const response = (await promise) as Response;
      return response.status;
    } catch (err) {
      if (err instanceof Response) return err.status;
      throw err;
    }
  }

  async function run(body: Record<string, unknown>, ctx: (r: Request) => unknown = userCtx) {
    requestBody = body;
    const request = createRequest();
    const { withContext } = await import('@curvenote/scms-server');
    vi.mocked(withContext).mockResolvedValueOnce(ctx(request) as never);
    return action({ request } as never);
  }

  it('a user cannot create a CHECK job (403), and enqueue is not called', async () => {
    const status = await thrownStatus(run({ job_type: KnownJobTypes.CHECK, payload: {} }));
    expect(status).toBe(403);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('a user cannot create an extension job type (registered TEST_EXTENSION_JOB) (403)', async () => {
    registerExtensionJobs.mockReturnValueOnce([{ jobType: 'TEST_EXTENSION_JOB' }]);
    const status = await thrownStatus(run({ job_type: 'TEST_EXTENSION_JOB', payload: {} }));
    expect(status).toBe(403);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it.each([KnownJobTypes.PUBLISH, KnownJobTypes.UNPUBLISH, KnownJobTypes.CONVERTER_TASK])(
    '%s is refused (403)',
    async (jobType) => {
      const status = await thrownStatus(run({ job_type: jobType, payload: {} }));
      expect(status).toBe(403);
      expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
    },
  );

  it('an omitted job_type (defaults to CHECK) is 403', async () => {
    const status = await thrownStatus(run({ payload: {} }));
    expect(status).toBe(403);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('the stale job reaper (REAP_STALE_JOBS) cannot be created over the API', async () => {
    const status = await thrownStatus(run({ job_type: 'REAP_STALE_JOBS', payload: {} }));
    expect([400, 403]).toContain(status);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('the link metadata fetch (FETCH_LINK_METADATA) cannot be created over the API', async () => {
    const status = await thrownStatus(
      run({ job_type: 'FETCH_LINK_METADATA', payload: { keys: ['doi:10.1101/x'] } }),
    );
    expect([400, 403]).toContain(status);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('an unknown job_type is still 400', async () => {
    const status = await thrownStatus(run({ job_type: 'NOT_A_JOB_TYPE', payload: {} }));
    expect(status).toBe(400);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('a job handshake cannot create jobs (authorized.handshake, service-account user) (403)', async () => {
    const status = await thrownStatus(
      run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, handshakeCtx),
    );
    expect(status).toBe(403);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it('CLI still works: CLI_CHECK with payload and results is 201, QUEUED, invoked_by_id is the caller, and onExistingId: reject is passed', async () => {
    enqueueAndDispatchJob.mockResolvedValueOnce({
      job_id: 'job-cli',
      job_type: KnownJobTypes.CLI_CHECK,
      status: 'DISPATCHED' as const,
    } as never);
    const response = (await run({
      job_type: KnownJobTypes.CLI_CHECK,
      payload: { site: 'test-site', key: 'k' },
      results: { checks: {} },
    })) as Response;

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: 'job-cli', status: 'QUEUED' });
    expect(enqueueAndDispatchJob).toHaveBeenCalledOnce();
    expect(enqueueAndDispatchJob).toHaveBeenCalledWith(
      expect.objectContaining({
        job_type: KnownJobTypes.CLI_CHECK,
        invoked_by_id: 'user-1',
        onExistingId: 'reject',
      }),
    );
  });

  it('the 409 from the enqueue (an id that already exists) is the response', async () => {
    const { httpError } = await import('@curvenote/scms-core');
    enqueueAndDispatchJob.mockRejectedValueOnce(httpError(409, 'Job id already exists') as never);
    const status = await thrownStatus(
      run({
        id: '018b9034-d660-7a20-9135-5794c1eb0bfc',
        job_type: KnownJobTypes.CLI_CHECK,
        payload: {},
      }),
    );
    expect(status).toBe(409);
  });

  describe('the payload-capped body reader', () => {
    async function reader() {
      const { readLimitedJsonBody } = await import('@curvenote/scms-server');
      return vi.mocked(readLimitedJsonBody);
    }

    it('POST /v1/jobs reads its body with group createJob and principal user', async () => {
      requestBody = { job_type: KnownJobTypes.CLI_CHECK, payload: {} };
      const request = createRequest();
      const ctx = userCtx(request);
      const { withContext } = await import('@curvenote/scms-server');
      vi.mocked(withContext).mockResolvedValueOnce(ctx as never);
      expect(((await action({ request } as never)) as Response).status).toBe(201);
      const read = await reader();
      expect(read).toHaveBeenCalledOnce();
      expect(read).toHaveBeenCalledWith(request, {
        methods: ['POST'],
        group: 'createJob',
        config: (ctx as { $config: unknown }).$config,
        principal: 'user',
      });
    });

    it('a 413 from the reader is returned as is', async () => {
      const { httpError } = await import('@curvenote/scms-core');
      (await reader()).mockRejectedValueOnce(httpError(413, 'payload too large') as never);
      const status = await thrownStatus(run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }));
      expect(status).toBe(413);
      expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
    });

    it('the body is read after the user check', async () => {
      expect(
        await thrownStatus(
          run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) =>
            routeCtx({ request }),
          ),
        ),
      ).toBe(401);
      expect(
        await thrownStatus(run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, handshakeCtx)),
      ).toBe(403);
      expect(
        await thrownStatus(
          run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) =>
            userCtx(request, { disabled: true }),
          ),
        ),
      ).toBe(401);
      expect(await reader()).not.toHaveBeenCalled();
    });
  });

  describe('the rate limit', () => {
    async function limiter() {
      const { enforceRateLimit } = await import('@curvenote/scms-server');
      return vi.mocked(enforceRateLimit);
    }

    it('POST /v1/jobs calls enforceRateLimit with createJob and the user subject after the user check', async () => {
      requestBody = { job_type: KnownJobTypes.CLI_CHECK, payload: {} };
      const request = createRequest();
      const ctx = userCtx(request);
      const { withContext, readLimitedJsonBody } = await import('@curvenote/scms-server');
      vi.mocked(withContext).mockResolvedValueOnce(ctx as never);
      expect(((await action({ request } as never)) as Response).status).toBe(201);
      const limit = await limiter();
      expect(limit).toHaveBeenCalledOnce();
      expect(limit).toHaveBeenCalledWith(
        (ctx as { $config: unknown }).$config,
        request,
        'createJob',
        {
          kind: 'user',
          id: 'user-1',
        },
      );
      // Counted before the body is read
      expect(limit.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(readLimitedJsonBody).mock.invocationCallOrder[0],
      );
    });

    it('a 429 from it is returned as is', async () => {
      const { httpError } = await import('@curvenote/scms-core');
      (await limiter()).mockRejectedValueOnce(
        httpError(429, 'Too Many Requests', undefined, {
          headers: { 'Retry-After': '30' },
        }) as never,
      );
      const status = await thrownStatus(run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }));
      expect(status).toBe(429);
      expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
    });

    it('anonymous, a handshake and a disabled user are refused before anything is counted', async () => {
      await thrownStatus(
        run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) => routeCtx({ request })),
      );
      await thrownStatus(run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, handshakeCtx));
      await thrownStatus(
        run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) =>
          userCtx(request, { disabled: true }),
        ),
      );
      expect(await limiter()).not.toHaveBeenCalled();
    });
  });

  it('anonymous is 401', async () => {
    const status = await thrownStatus(
      run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) => routeCtx({ request })),
    );
    expect(status).toBe(401);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });

  it.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['not yet approved', { ready_for_approval: true }],
  ])('a %s user is 401', async (_label, flags) => {
    const status = await thrownStatus(
      run({ job_type: KnownJobTypes.CLI_CHECK, payload: {} }, (request) => userCtx(request, flags)),
    );
    expect(status).toBe(401);
    expect(enqueueAndDispatchJob).not.toHaveBeenCalled();
  });
});
