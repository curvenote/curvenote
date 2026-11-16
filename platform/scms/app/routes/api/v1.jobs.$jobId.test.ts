/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';

const OWNER = { id: 'owner-1', system_role: 'USER' };
const OTHER_USER = { id: 'other-1', system_role: 'USER' };
const ADMIN = { id: 'admin-1', system_role: 'ADMIN' };

type TestCtx = {
  user?: { id: string; system_role: string };
  authorized: { curvenote: boolean; handshake: boolean };
  claims: { handshake?: { jobId: string } };
};

let ctx: TestCtx;
let storedJob: { status: string; invoked_by_id: string | null } | null;

const update = vi.fn(async () => ({ id: 'job-1', status: JobStatus.COMPLETED }));
const findUnique = vi.fn(async () => storedJob);

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    withContext: vi.fn(async () => ctx),
    getPrismaClient: vi.fn(async () => ({ job: { findUnique } })),
    ensureJsonBodyFromMethod: vi.fn(async () => ({ status: JobStatus.COMPLETED })),
    registerExtensionJobs: vi.fn(() => []),
    jobs: { update },
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const { action } = await import('./v1.jobs.$jobId');

function patch(jobId = 'job-1') {
  const request = new Request(`http://localhost/v1/jobs/${jobId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: JobStatus.COMPLETED }),
  });
  return action({ request, params: { jobId } } as never);
}

function withUserToken(user: TestCtx['user']): TestCtx {
  return { user, authorized: { curvenote: true, handshake: false }, claims: {} };
}

function withHandshake(jobId: string): TestCtx {
  return { authorized: { curvenote: false, handshake: true }, claims: { handshake: { jobId } } };
}

describe('PATCH /v1/jobs/:jobId action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storedJob = { status: JobStatus.RUNNING, invoked_by_id: OWNER.id };
  });

  it("refuses another user's token and leaves the job unchanged", async () => {
    ctx = withUserToken(OTHER_USER);
    await expect(patch()).rejects.toMatchObject({ status: 403 });
    expect(update).not.toHaveBeenCalled();
  });

  it('lets the job owner update the job', async () => {
    ctx = withUserToken(OWNER);
    const response = await patch();
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
  });

  it("lets a system admin update another user's job", async () => {
    ctx = withUserToken(ADMIN);
    const response = await patch();
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
  });

  it('lets the handshake for this job update it', async () => {
    ctx = withHandshake('job-1');
    const response = await patch();
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
  });

  it('refuses a handshake for a different job', async () => {
    ctx = withHandshake('job-2');
    await expect(patch()).rejects.toMatchObject({ status: 401 });
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a request with neither a user token nor a handshake', async () => {
    ctx = { authorized: { curvenote: false, handshake: false }, claims: {} };
    await expect(patch()).rejects.toMatchObject({ status: 401 });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED])(
    'refuses to update a %s job',
    async (status) => {
      storedJob = { status, invoked_by_id: OWNER.id };
      ctx = withUserToken(OWNER);
      await expect(patch()).rejects.toMatchObject({ status: 400 });
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('answers 404 for a job that does not exist', async () => {
    storedJob = null;
    ctx = withHandshake('job-1');
    await expect(patch()).rejects.toMatchObject({ status: 404 });
    expect(update).not.toHaveBeenCalled();
  });
});
