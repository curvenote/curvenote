/* eslint-disable import/no-extraneous-dependencies */
/**
 * A scoped job token (`scms-job+jwt`) on the request. It is a credential only on a route
 * that opts in (`allowJobToken: true`), it never sets a user and never reads the session cookie,
 * and every verification failure is a bare 401. `POST /app/settings/tokens` refuses a job token.
 *
 * Real `withContext` and the real wrappers, given real tokens from `@curvenote/scms-server/testing`.
 * Mocked: the config, the session store (a cookie for a system admin is always present), the
 * database's user lookup, the site loaders, and `dbJobTokenLookup`, which reads job rows from
 * `memoryJobLookup`.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { app } from '@curvenote/scms-core/server';
import type { JobRegistration } from '@curvenote/scms-core';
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
  getSession: vi.fn(),
  lookup: undefined as any,
  dbGetSite: vi.fn(),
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
    getSession: state.getSession,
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
vi.mock('../../src/backend/loaders/sites/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSite: (...args: unknown[]) => state.dbGetSite(...args),
}));

import {
  Context,
  withAPISecureContext,
  withAppAdminContext,
  withAppScopedContext,
  withContext,
} from '../../src/backend/context.server.js';
import { withSecureSiteContext } from '../../src/backend/context.site.secure.server.js';
import { withAPISiteContext } from '../../src/backend/context.site.server.js';
import {
  isJobTokenContext,
  withAPIWorkerContext,
} from '../../src/backend/jobTokenContext.server.js';

const JOB = { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: 'user-invoker' };
const OPT_IN = { allowJobToken: true } as const;
const ADMIN = users.systemAdmin();
const TAG = '[job-token]';

const spies: Record<'log' | 'info' | 'warn' | 'error', ReturnType<typeof vi.spyOn>> = {} as any;

function lines(): string[] {
  return Object.values(spies).flatMap((spy) => spy.mock.calls.map(serializeArgs));
}

function refusalLines(): string[] {
  return lines().filter((line) => line.startsWith(`${TAG} refused`));
}

function bearer(token: string) {
  return `Bearer ${token}`;
}

function args(token: string, path = '/v1/jobs/job-1', method = 'PATCH') {
  return argsFor(method, path, { authorization: bearer(token), cookie: 'session=admin' });
}

async function expect401(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  expect(thrown, 'expected a thrown 401 Response').toBeInstanceOf(Response);
  expect((thrown as Response).status).toBe(401);
  return thrown as Response;
}

beforeEach(() => {
  state.config = testConfig();
  state.lookup = memoryJobLookup([
    jobRow({ id: 'job-1' }),
    jobRow({ id: 'job-2' }),
    jobRow({ id: 'job-done', status: JobStatus.COMPLETED }),
    jobRow({ id: 'job-revoked', token_version: 2 }),
    jobRow({ id: 'job-publish', job_type: 'PUBLISH' }),
    jobRow({ id: 'job-ext', job_type: 'TEST_EXTENSION_JOB' }),
  ]);
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
    if (where.id === TEST_IDS.serviceAccount) return users.serviceAccount();
    if (where.id === ADMIN.id) return ADMIN;
    return null;
  });
  // A system admin's session cookie is always present: a job-token request must never read it
  state.getSession.mockReset();
  state.getSession.mockImplementation(async () => ({
    get: (key: string) => (key === 'user' ? { userId: ADMIN.id } : undefined),
  }));
  state.dbGetSite.mockReset().mockResolvedValue({
    id: 'site-1',
    name: 'test-site',
    private: true,
    restricted: true,
    metadata: { title: 'Test Site' },
  });
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    spies[level] = vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a job token on an opted-in route', () => {
  test('an opted-in route accepts a job token: authorized.job, no user, scopes []', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withContext(args(token), OPT_IN);
    expect(ctx.user).toBeUndefined();
    expect(ctx.scopes).toEqual([]);
    expect(ctx.authorized).toEqual({
      user: false,
      preview: false,
      curvenote: false,
      handshake: false,
      job: true,
    });
    expect(ctx.$jobPrincipal).toMatchObject({
      kind: 'job',
      jobId: 'job-1',
      jobType: 'CONVERTER_TASK',
      onBehalfOf: 'user-invoker',
    });
    expect(ctx.claims.job?.act.sub).toBe('job:job-1');
    expect(ctx.$jobTokenClaims).toBe(ctx.claims.job);
    expect(isJobTokenContext(ctx)).toBe(true);
    expect(state.userFindUnique).not.toHaveBeenCalled();
    // A success writes no line
    expect(lines().filter((line) => line.includes(TAG))).toEqual([]);
  });

  test('the bare token is accepted too (no Bearer prefix), as the handshake is', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withContext(
      argsFor('PATCH', '/v1/jobs/job-1', { authorization: token }),
      OPT_IN,
    );
    expect(ctx.authorized.job).toBe(true);
  });

  test('a job token never reads the session cookie (a system admin cookie is present)', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withContext(args(token), OPT_IN);
    expect(ctx.user).toBeUndefined();
    expect(state.getSession).not.toHaveBeenCalled();
    await expect401(withContext(args(token)));
    expect(state.getSession).not.toHaveBeenCalled();
  });

  test('initializeFrom copies the job principal and claims', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withContext(args(token), OPT_IN);
    const copy = new Context(ctx.$config, ctx.$auth, ctx.$sessionStorage, ctx.request);
    copy.initializeFrom(ctx);
    expect(copy.authorized.job).toBe(true);
    expect(copy.$jobPrincipal).toEqual(ctx.$jobPrincipal);
    expect(copy.claims.job).toEqual(ctx.claims.job);
    expect(copy.user).toBeUndefined();
  });

  test('a job type whose profile an extension registers is accepted when the route passes the extension jobs', async () => {
    const profile = testTokenProfile('TEST_EXTENSION_JOB');
    const extensionJobs = [
      { jobType: 'TEST_EXTENSION_JOB', handler: async () => undefined, tokenProfile: profile },
    ] as JobRegistration[];
    const token = await machine.jobToken({ ...JOB, id: 'job-ext', type: 'TEST_EXTENSION_JOB' });
    const ctx = await withContext(args(token, '/v1/jobs/job-ext'), { ...OPT_IN, extensionJobs });
    expect(ctx.$jobPrincipal?.jobType).toBe('TEST_EXTENSION_JOB');
    // Without the registration the type has no profile: refused
    await expect401(withContext(args(token, '/v1/jobs/job-ext'), OPT_IN));
  });
});

describe('a job token anywhere else is 401', () => {
  test('a job token on withAppScopedContext (POST /app/settings/tokens) is 401', async () => {
    const token = await machine.jobToken(JOB);
    await expect401(
      withAppScopedContext(args(token, '/app/settings/tokens', 'POST'), [
        app.settings.tokens.manage,
      ]),
    );
    expect(state.userFindUnique).not.toHaveBeenCalled();
    expect(state.getSession).not.toHaveBeenCalled();
  });

  test('a job token on withAppAdminContext, withAPISecureContext (GET /v1/my/user), withAPISiteContext, withSecureSiteContext is 401', async () => {
    const token = await machine.jobToken(JOB);
    await expect401(withAppAdminContext(args(token, '/app/system/users', 'GET')));
    await expect401(withAPISecureContext(args(token, '/v1/my/user', 'GET')));
    await expect401(
      withAPISecureContext(args(token, '/v1/my/user', 'GET'), { allowJobHandshake: true }),
    );
    await expect401(
      withAPISiteContext(
        { ...args(token, '/v1/sites/test-site', 'GET'), params: { siteName: 'test-site' } },
        [],
      ),
    );
    await expect401(
      withSecureSiteContext({
        ...args(token, '/v1/sites/test-site', 'GET'),
        params: { siteName: 'test-site' },
      }),
    );
    expect(state.userFindUnique).not.toHaveBeenCalled();
    expect(state.getSession).not.toHaveBeenCalled();
  });

  test('a job token on a public route that reads tokens (GET /v1) is 401', async () => {
    const token = await machine.jobToken(JOB);
    await expect401(withContext(args(token, '/v1', 'GET')));
    // The job handshake opt-in is not a job token opt-in
    await expect401(withContext(args(token), { allowJobHandshake: true }));
  });

  test('a route with noTokens never reads the header: a job token changes nothing', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withContext(args(token), { noTokens: true });
    expect(ctx.authorized.job).toBe(false);
    expect(ctx.$jobPrincipal).toBeUndefined();
  });
});

describe('every verification failure is a bare 401', () => {
  const cases: [string, () => Promise<string>, string][] = [
    ['other key', () => machine.jobToken(JOB, { key: 'other' }), '/v1/jobs/job-1'],
    [
      'expired',
      () => machine.jobToken(JOB, { now: Math.floor(Date.now() / 1000) - 7200 }),
      '/v1/jobs/job-1',
    ],
    ['revoked', () => machine.jobToken({ ...JOB, id: 'job-revoked' }), '/v1/jobs/job-revoked'],
    ['finished job', () => machine.jobToken({ ...JOB, id: 'job-done' }), '/v1/jobs/job-done'],
    ['unknown job', () => machine.jobToken({ ...JOB, id: 'job-missing' }), '/v1/jobs/job-missing'],
    [
      'in-process job type',
      () =>
        machine.jobToken(
          { ...JOB, id: 'job-publish', type: 'PUBLISH' },
          { profile: testTokenProfile('PUBLISH') },
        ),
      '/v1/jobs/job-publish',
    ],
  ];

  test.each(cases)('%s → 401', async (_name, make, path) => {
    const token = await make();
    const response = await expect401(withContext(args(token, path), OPT_IN));
    expect(await response.clone().text()).not.toContain('job');
    expect(state.getSession).not.toHaveBeenCalled();
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });

  test('a job token when api.machineTokens is absent is 401', async () => {
    const token = await machine.jobToken(JOB);
    state.config = testConfig({ api: { machineTokens: undefined } });
    await expect401(withContext(args(token), OPT_IN));
    expect(state.getSession).not.toHaveBeenCalled();
  });

  test('a refusal logs the failure name and pathname only', async () => {
    const token = await machine.jobToken({ ...JOB, id: 'job-done' });
    const request = argsFor('PATCH', '/v1/jobs/job-done?secret=query-value', {
      authorization: bearer(token),
    });
    await expect401(withContext(request, OPT_IN));
    expect(refusalLines()).toHaveLength(1);
    const [line] = refusalLines();
    expect(line).toContain('status');
    expect(line).toContain('/v1/jobs/job-done');
    expect(line).not.toContain('query-value');
    for (const any of lines()) expect(any).not.toContain(token);
  });

  test('a job token on a route that has not opted in writes one refusal line', async () => {
    const token = await machine.jobToken(JOB);
    await expect401(withContext(args(token, '/v1/my/user', 'GET')));
    expect(refusalLines()).toHaveLength(1);
    for (const any of lines()) expect(any).not.toContain(token);
  });
});

describe('the legacy handshake is unchanged', () => {
  test('a legacy handshake on the same route behaves exactly as today', async () => {
    const handshake = legacy.jobToken('job-1', 'CONVERTER_TASK');
    for (const opts of [
      { allowJobHandshake: true },
      { allowJobHandshake: true, allowJobToken: true as const },
    ]) {
      const ctx = await withContext(args(handshake), opts);
      expect(ctx.authorized.handshake).toBe(true);
      expect(ctx.authorized.job).toBe(false);
      expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
      expect(ctx.$handshakeClaims).toEqual(
        expect.objectContaining({ jobId: 'job-1', audience: 'CONVERTER_TASK' }),
      );
      expect(ctx.$jobPrincipal).toBeUndefined();
    }
  });

  test('a CLI user token is unchanged on an opted-in route', async () => {
    const user = users.user();
    state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === user.id ? user : null,
    );
    const ctx = await withContext(
      argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(userToken(user)) }),
      OPT_IN,
    );
    expect(ctx.authorized.curvenote).toBe(true);
    expect(ctx.authorized.job).toBe(false);
    expect(ctx.user?.id).toBe(user.id);
  });
});

describe('withAPIWorkerContext', () => {
  test('a job token gives a context with no user', async () => {
    const token = await machine.jobToken(JOB);
    const ctx = await withAPIWorkerContext(args(token), { allowJobToken: true });
    expect(ctx.authorized.job).toBe(true);
    expect(ctx.user).toBeUndefined();
    expect(isJobTokenContext(ctx)).toBe(true);
  });

  test('a CLI user token gives a secure context with the user', async () => {
    const user = users.user();
    state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === user.id ? user : null,
    );
    const ctx = await withAPIWorkerContext(
      argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(userToken(user)) }),
      { allowJobToken: true },
    );
    expect(ctx.user?.id).toBe(user.id);
    expect(isJobTokenContext(ctx)).toBe(false);
  });

  test('a legacy handshake needs the handshake opt-in, as withAPISecureContext', async () => {
    const handshake = legacy.jobToken('job-1', 'CONVERTER_TASK');
    const ctx = await withAPIWorkerContext(args(handshake), {
      allowJobHandshake: true,
      allowJobToken: true,
    });
    expect(ctx.authorized.handshake).toBe(true);
    expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
    await expect401(withAPIWorkerContext(args(handshake), { allowJobToken: true }));
  });

  test('no credential, or a refused job token, is 401', async () => {
    await expect401(
      withAPIWorkerContext(argsFor('PATCH', '/v1/jobs/job-1'), { allowJobToken: true }),
    );
    const done = await machine.jobToken({ ...JOB, id: 'job-done' });
    await expect401(withAPIWorkerContext(args(done, '/v1/jobs/job-done'), { allowJobToken: true }));
  });
});
