/* eslint-disable import/no-extraneous-dependencies */
/**
 * PATCH /v1/works/:workId/versions/:workVersionId/contains: route wiring for the handshake route
 * guard and for scoped job tokens.
 *
 * The wrapper is mocked with a plain context object, so these tests only prove the route's
 * wiring: the options it passes to `withAPIWorkerContext`, that it binds a handshake to the
 * linked job (`assertHandshakeBoundToJob`, the real helper from the built package), and that a job
 * token is decided by its grant on the URL's work version (`requireJobGrant`, real), before any
 * lookup, with no LinkedJob read. How a real
 * signed token becomes that context is proven in
 * packages/scms-server/tests/auth/withContextHandshake.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import type { AuthorizationDetail } from '@curvenote/scms-core';
import { routeCtx, users } from '@curvenote/scms-server/testing';

const withAPIWorkerContext = vi.fn();
const workVersionFindUnique = vi.fn();
const workFindUnique = vi.fn();
const linkedJobFindFirst = vi.fn();
const transaction = vi.fn();

// Reaper activity: counted after a successful request
const countJobActivity = vi.fn(async () => undefined);
vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    countJobActivity,
    withAPIWorkerContext,
    getPrismaClient: vi.fn(async () => ({
      workVersion: { findUnique: workVersionFindUnique, update: vi.fn(() => 'wv-update') },
      work: { findUnique: workFindUnique, update: vi.fn(() => 'work-update') },
      linkedJob: { findFirst: linkedJobFindFirst },
      $transaction: transaction,
    })),
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { action } = await import('./v1.works.$workId.versions.$workVersionId.contains');

function args() {
  return {
    params: { workId: 'work-1', workVersionId: 'wv-1' },
    request: new Request('http://localhost/v1/works/work-1/versions/wv-1/contains', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contains: ['figures'] }),
    }),
  } as never;
}

/** A context as the real withAPIWorkerContext leaves it after verifying a job handshake. */
function handshakeCtx(request: Request, audience: string) {
  return routeCtx({
    request,
    user: users.serviceAccount(),
    handshake: { jobId: 'job-1', jobType: audience },
  });
}

/**
 * The linked job row, honouring the query's `select` the way Prisma does: `job_type` is only on
 * the row when the route asks for it.
 */
function linkedJobFor(jobType: string, status: JobStatus) {
  return async (query: any) => {
    const select = query?.include?.job?.select ?? {};
    const job: Record<string, unknown> = { id: 'job-1', status };
    if (select.job_type) job.job_type = jobType;
    return { id: 'lj-1', work_version_id: 'wv-1', job_id: 'job-1', job };
  };
}

describe('PATCH /v1/works/:workId/versions/:workVersionId/contains handshake route guard wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workVersionFindUnique.mockResolvedValue({ id: 'wv-1', work_id: 'work-1', contains: [] });
    workFindUnique.mockResolvedValue({ id: 'work-1', contains: [] });
    linkedJobFindFirst.mockImplementation(linkedJobFor('CONVERTER_TASK', JobStatus.RUNNING));
    transaction.mockResolvedValue([]);
  });

  it('passes { allowJobHandshake: true, allowJobToken: true } to withAPIWorkerContext', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK'));
    await action(a);
    expect(withAPIWorkerContext).toHaveBeenCalledWith(
      a,
      expect.objectContaining({ allowJobHandshake: true, allowJobToken: true }),
    );
  });

  it('refuses a handshake whose audience is not the linked job type under enforce (401)', async () => {
    const a = args() as any;
    linkedJobFindFirst.mockImplementation(linkedJobFor('CHECK', JobStatus.RUNNING));
    withAPIWorkerContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK'));
    await expect(action(a)).rejects.toMatchObject({ status: 401 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([JobStatus.QUEUED, JobStatus.RUNNING])(
    'accepts a %s linked job with matching audience (200): the converter still works',
    async (status) => {
      const a = args() as any;
      linkedJobFindFirst.mockImplementation(linkedJobFor('CONVERTER_TASK', status));
      withAPIWorkerContext.mockResolvedValue(handshakeCtx(a.request, 'CONVERTER_TASK'));
      const response = await action(a);
      expect(response.status).toBe(200);
      expect(transaction).toHaveBeenCalledOnce();
    },
  );
});

/** A context as the real withAPIWorkerContext leaves it after verifying a job token with these details. */
function jobCtx(request: Request, details: AuthorizationDetail[]) {
  return routeCtx({ request, job: { jobId: 'job-1', jobType: 'CONVERTER_TASK', details } });
}

const versionGrant = (
  id: string,
  actions = ['files:write', 'contains:write'],
): AuthorizationDetail[] => [
  { type: 'job', id: 'job-1', actions: ['update'] },
  { type: 'work_version', id, actions },
];

describe('PATCH /v1/works/:workId/versions/:workVersionId/contains with a scoped job token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workVersionFindUnique.mockResolvedValue({ id: 'wv-1', work_id: 'work-1', contains: [] });
    linkedJobFindFirst.mockResolvedValue(null);
    workFindUnique.mockResolvedValue({ id: 'work-1', contains: [] });
    transaction.mockResolvedValue([]);
  });

  it('200 for its own work version, with no LinkedJob read', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(jobCtx(a.request, versionGrant('wv-1')));
    const response = await action(a);
    expect(response.status).toBe(200);
    expect(transaction).toHaveBeenCalledOnce();
    expect(linkedJobFindFirst).not.toHaveBeenCalled();
  });

  it('403 for another work version, before any lookup', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(jobCtx(a.request, versionGrant('wv-2')));
    await expect(action(a)).rejects.toMatchObject({ status: 403 });
    expect(workVersionFindUnique).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('403 for a token on its version without contains:write', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(
      jobCtx(a.request, versionGrant('wv-1', ['files:write'])),
    );
    await expect(action(a)).rejects.toMatchObject({ status: 403 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('403 for a job-only token', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(
      jobCtx(a.request, [{ type: 'job', id: 'job-1', actions: ['update'] }]),
    );
    await expect(action(a)).rejects.toMatchObject({ status: 403 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("404 when the granted version is not on the URL's work (kept)", async () => {
    const a = args() as any;
    workVersionFindUnique.mockResolvedValue({ id: 'wv-1', work_id: 'work-2', contains: [] });
    withAPIWorkerContext.mockResolvedValue(jobCtx(a.request, versionGrant('wv-1')));
    await expect(action(a)).rejects.toMatchObject({ status: 404 });
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('PATCH /v1/works/:workId/versions/:workVersionId/contains bounds the body', () => {
  const patch = (body: BodyInit) =>
    ({
      params: { workId: 'work-1', workVersionId: 'wv-1' },
      request: new Request('http://localhost/v1/works/work-1/versions/wv-1/contains', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
    }) as never;

  beforeEach(() => {
    vi.clearAllMocks();
    workVersionFindUnique.mockResolvedValue({ id: 'wv-1', work_id: 'work-1', contains: [] });
    linkedJobFindFirst.mockImplementation(linkedJobFor('CONVERTER_TASK', JobStatus.RUNNING));
    workFindUnique.mockResolvedValue({ id: 'work-1', contains: [] });
    transaction.mockResolvedValue([]);
    withAPIWorkerContext.mockImplementation(async (a: any) =>
      handshakeCtx(a.request, 'CONVERTER_TASK'),
    );
  });

  it('a body over maxBytes.jsonBody is refused 413 before validation', async () => {
    const a = patch(JSON.stringify({ contains: ['a'.repeat(4 * 1024 * 1024)] }));
    await expect(action(a)).rejects.toMatchObject({ status: 413 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each<[string, unknown]>([
    ['over the item cap', { contains: Array(1025).fill('x') }],
    ['a label over the char cap', { contains: ['a'.repeat(256)] }],
    ['empty', { contains: [] }],
  ])('%s gets a 400, nothing is written', async (_label, body) => {
    const a = patch(JSON.stringify(body));
    await expect(action(a)).rejects.toMatchObject({ status: 400 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('the caps still admit a large real merge (200)', async () => {
    const a = patch(JSON.stringify({ contains: Array(1024).fill('myst') }));
    expect((await action(a)).status).toBe(200);
    expect(transaction).toHaveBeenCalledOnce();
  });
});

describe('PATCH /v1/works/:workId/versions/:workVersionId/contains reaper activity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workVersionFindUnique.mockResolvedValue({ id: 'wv-1', work_id: 'work-1', contains: [] });
    linkedJobFindFirst.mockImplementation(linkedJobFor('CONVERTER_TASK', JobStatus.RUNNING));
    workFindUnique.mockResolvedValue({ id: 'work-1', contains: [] });
    transaction.mockResolvedValue([]);
  });

  it('reaper activity: a contains write by a job token or a legacy handshake counts as its job activity', async () => {
    for (const make of [
      (request: Request) => jobCtx(request, versionGrant('wv-1')),
      (request: Request) => handshakeCtx(request, 'CONVERTER_TASK'),
    ]) {
      countJobActivity.mockClear();
      const a = args() as any;
      const context = make(a.request);
      withAPIWorkerContext.mockResolvedValue(context);
      expect((await action(a)).status).toBe(200);
      expect(countJobActivity).toHaveBeenCalledExactlyOnceWith(context);
    }
  });

  it('reaper activity: a refused contains write counts nothing', async () => {
    const a = args() as any;
    withAPIWorkerContext.mockResolvedValue(jobCtx(a.request, versionGrant('wv-2')));
    await expect(action(a)).rejects.toMatchObject({ status: 403 });
    expect(countJobActivity).not.toHaveBeenCalled();
  });
});
