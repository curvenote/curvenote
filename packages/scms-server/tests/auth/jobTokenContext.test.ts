/* eslint-disable import/no-extraneous-dependencies */
/**
 * The helpers routes use once `withContext` has verified a job token. Every context
 * here comes from the real `withContext` given a real token; only the config, session store,
 * user lookup and `dbJobTokenLookup` are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { job as jobScopes } from '@curvenote/scms-core/server';
import { JobStatus } from '@curvenote/scms-db';
import {
  argsFor,
  caught,
  jobRow,
  legacy,
  machine,
  memoryJobLookup,
  serializeArgs,
  testConfig,
  testTokenProfile,
  userToken,
  users,
  TEST_IDS,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  userFindUnique: vi.fn(),
  lookup: undefined as any,
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({ get: () => undefined })),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: { findUnique: state.userFindUnique },
    job: { findUnique: vi.fn(async () => null) },
  })),
}));
vi.mock('../../src/backend/roles.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: actual.getDefaultSystemRoleScopes(role),
      date_created: null,
      date_modified: null,
    })),
  };
});
vi.mock('../../src/backend/jobs/profiles/tokenVersion.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbJobTokenLookup: () => state.lookup,
}));

import { withContext } from '../../src/backend/context.server.js';
import {
  jobTokenDetails,
  requireJobGrant,
  stageNamespace,
  verifyJobTokenFromRequest,
} from '../../src/backend/jobTokenContext.server.js';

const JOB = { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-invoker' };
const UPLOAD_PROFILE = testTokenProfile('CONVERTER_TASK', {
  details: (job) => [
    { type: 'job', id: job.id, actions: ['update'] },
    { type: 'upload', cdn: 'cdn-1', key_prefix: 'works/v1/', actions: ['stage'] },
  ],
});

async function jobCtx(token?: string) {
  return withContext(
    argsFor('PATCH', '/v1/jobs/job-1', {
      authorization: `Bearer ${token ?? (await machine.jobToken(JOB))}`,
    }),
    { allowJobToken: true },
  );
}

async function status(fn: () => unknown) {
  const thrown = await caught(fn);
  expect(thrown).toBeInstanceOf(Response);
  return (thrown as Response).status;
}

beforeEach(() => {
  state.config = testConfig();
  state.lookup = memoryJobLookup([
    jobRow({ id: 'job-1' }),
    jobRow({ id: 'job-done', status: JobStatus.COMPLETED }),
  ]);
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === TEST_IDS.serviceAccount ? users.serviceAccount() : null,
  );
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requireJobGrant', () => {
  test('allows its own job and returns the deciding grant', async () => {
    const ctx = await jobCtx();
    const grant = requireJobGrant(ctx, jobScopes.update, { kind: 'job', id: 'job-1' });
    expect(grant).toMatchObject({
      scope: jobScopes.update,
      resource: { kind: 'job', id: 'job-1' },
    });
  });

  test('403 on another job, with no reason in the body', async () => {
    const ctx = await jobCtx();
    const thrown = (await caught(() =>
      requireJobGrant(ctx, jobScopes.update, { kind: 'job', id: 'job-2' }),
    )) as Response;
    expect(thrown.status).toBe(403);
    expect(await thrown.clone().text()).not.toMatch(/job-2|job:update|holds/);
  });

  test('403 for a scope the token does not carry on its own job', async () => {
    const ctx = await jobCtx();
    expect(
      await status(() => requireJobGrant(ctx, jobScopes.read, { kind: 'job', id: 'job-1' })),
    ).toBe(403);
  });

  test('no-op without a job token', async () => {
    const handshake = await withContext(
      argsFor('PATCH', '/v1/jobs/job-1', {
        authorization: `Bearer ${legacy.jobToken('job-1', 'CONVERTER_TASK')}`,
      }),
      { allowJobHandshake: true, allowJobToken: true },
    );
    expect(requireJobGrant(handshake, jobScopes.update, { kind: 'job', id: 'job-2' })).toBe(
      undefined,
    );
    const anonymous = await withContext(argsFor('GET', '/v1'));
    expect(requireJobGrant(anonymous, jobScopes.update, { kind: 'job', id: 'job-2' })).toBe(
      undefined,
    );
  });
});

describe('jobTokenDetails', () => {
  test("returns the token's details", async () => {
    const ctx = await jobCtx(await machine.jobToken(JOB, { profile: UPLOAD_PROFILE }));
    expect(jobTokenDetails(ctx)).toEqual([
      { type: 'job', id: 'job-1', actions: ['update'] },
      { type: 'upload', cdn: 'cdn-1', key_prefix: 'works/v1/', actions: ['stage'] },
    ]);
  });

  test('[] without a job token', async () => {
    expect(jobTokenDetails(await withContext(argsFor('GET', '/v1')))).toEqual([]);
  });
});

describe('stageNamespace', () => {
  test('jobs/<jobId> for a job token', async () => {
    expect(stageNamespace(await jobCtx())).toBe('jobs/job-1');
  });

  test('the user id for a CLI user', async () => {
    const user = users.user();
    state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === user.id ? user : null,
    );
    const ctx = await withContext(
      argsFor('POST', '/v1/uploads/stage', { authorization: `Bearer ${userToken(user)}` }),
    );
    expect(stageNamespace(ctx)).toBe(user.id);
  });

  test('the service account id for a legacy handshake', async () => {
    const ctx = await withContext(
      argsFor('POST', '/v1/uploads/stage', {
        authorization: `Bearer ${legacy.jobToken('job-1', 'CONVERTER_TASK')}`,
      }),
      { allowJobHandshake: true },
    );
    expect(stageNamespace(ctx)).toBe(TEST_IDS.serviceAccount);
  });

  test('401 with no one to stage for', async () => {
    expect(await status(async () => stageNamespace(await withContext(argsFor('GET', '/v1'))))).toBe(
      401,
    );
  });
});

describe('verifyJobTokenFromRequest', () => {
  function request(token: string) {
    return new Request('https://scms.test/v1/checks/run/pdf-stored?x=secret', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  test('returns the principal and claims of a valid job token', async () => {
    const { principal, claims } = await verifyJobTokenFromRequest(
      request(await machine.jobToken(JOB)),
    );
    expect(principal.jobId).toBe('job-1');
    expect(claims.act.job_type).toBe('CONVERTER_TASK');
  });

  test('401 when jobType is given and differs', async () => {
    const token = await machine.jobToken(JOB);
    expect(
      await status(() => verifyJobTokenFromRequest(request(token), { jobType: 'CHECK' })),
    ).toBe(401);
    await expect(
      verifyJobTokenFromRequest(request(token), { jobType: 'CONVERTER_TASK' }),
    ).resolves.toBeTruthy();
  });

  test('401 on any failure: finished job, a legacy handshake, no header, no keys', async () => {
    const done = await machine.jobToken({ ...JOB, id: 'job-done' });
    expect(await status(() => verifyJobTokenFromRequest(request(done)))).toBe(401);
    expect(
      await status(() =>
        verifyJobTokenFromRequest(request(legacy.jobToken('job-1', 'CONVERTER_TASK'))),
      ),
    ).toBe(401);
    expect(
      await status(() =>
        verifyJobTokenFromRequest(new Request('https://scms.test/v1', { method: 'POST' })),
      ),
    ).toBe(401);
    const token = await machine.jobToken(JOB);
    state.config = testConfig({ api: { machineTokens: undefined } });
    expect(await status(() => verifyJobTokenFromRequest(request(token)))).toBe(401);
  });

  test('never logs the token or the query string', async () => {
    const done = await machine.jobToken({ ...JOB, id: 'job-done' });
    await caught(() => verifyJobTokenFromRequest(request(done)));
    const logged = (['log', 'info', 'warn', 'error'] as const).flatMap((level) =>
      (console[level] as unknown as ReturnType<typeof vi.fn>).mock.calls.map(serializeArgs),
    );
    for (const line of logged) {
      expect(line).not.toContain(done);
      expect(line).not.toContain('secret');
    }
  });
});
