/* eslint-disable import/no-extraneous-dependencies */
/**
 * `withAPISubmissionContext` with `allowJobToken`. A scoped job token builds the
 * `SubmissionContext` the way the legacy handshake branch does (the site, the submission in that
 * site, its work), with no user, once the token holds `jobScope` on the submission the URL names.
 * The grant is checked before the site or the submission is looked up, so the
 * answer is the same 403 whether the submission exists.
 *
 * Real `withAPISubmissionContext` and `withContext`, given real tokens from
 * `@curvenote/scms-server/testing`. Mocked: the config, the session store, the database's user
 * lookup, `dbJobTokenLookup` (rows from `memoryJobLookup`) and the site, submission and work
 * loaders.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { machine as machineScopes, site } from '@curvenote/scms-core/server';
import type { JobRegistration, TokenProfile } from '@curvenote/scms-core';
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
  users,
  TEST_IDS,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  userFindUnique: vi.fn(),
  getSession: vi.fn(),
  lookup: undefined as any,
  dbGetSite: vi.fn(),
  dbGetSubmission: vi.fn(),
  dbGetWork: vi.fn(),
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
vi.mock('../../src/backend/loaders/sites/submissions/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSubmission: (...args: unknown[]) => state.dbGetSubmission(...args),
}));
vi.mock('../../src/backend/loaders/works/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetWork: (...args: unknown[]) => state.dbGetWork(...args),
}));

import {
  SubmissionContext,
  withAPISubmissionContext,
} from '../../src/backend/context.submission.server.js';

const TYPE = 'TEST_STATUS_JOB';
const STATES = ['TEST_DONE', 'TEST_FAILED'];
const SCOPES = [site.submissions.update];
const PATH = '/v1/sites/test-site/submissions/sub-1/status';

/** A worker profile with a submission detail: status:write on its submission, with its states. */
const STATUS_PROFILE: TokenProfile = testTokenProfile(TYPE, {
  renewable: false,
  details: (job) => [
    { type: 'job', id: job.id, actions: ['update'] },
    ...(job.submissionId
      ? [
          {
            type: 'submission' as const,
            id: job.submissionId,
            actions: ['status:write'],
            states: job.states ?? [],
          },
        ]
      : []),
  ],
});

const EXTENSION_JOBS = [
  { jobType: TYPE, handler: async () => undefined, tokenProfile: STATUS_PROFILE },
] as JobRegistration[];

const JOB = { id: 'job-1', type: TYPE, submissionId: 'sub-1', states: STATES };

const OPTS = {
  allowHandshake: true,
  allowJobToken: true,
  jobScope: machineScopes.submissionStatusWrite,
  extensionJobs: EXTENSION_JOBS,
} as const;

const spies: Record<'log' | 'info' | 'warn' | 'error', ReturnType<typeof vi.spyOn>> = {} as any;

function lines(): string[] {
  return Object.values(spies).flatMap((spy) => spy.mock.calls.map(serializeArgs));
}

function args(token: string, submissionId = 'sub-1') {
  return {
    ...argsFor('PUT', `/v1/sites/test-site/submissions/${submissionId}/status`, {
      authorization: `Bearer ${token}`,
      cookie: 'session=admin',
    }),
    params: { siteName: 'test-site', submissionId },
  } as any;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const thrown = await caught(() => promise);
  expect(thrown, 'expected a thrown Response').toBeInstanceOf(Response);
  return (thrown as Response).status;
}

beforeEach(() => {
  state.config = testConfig();
  state.lookup = memoryJobLookup([
    jobRow({ id: 'job-1', job_type: TYPE }),
    jobRow({ id: 'job-done', job_type: TYPE, status: JobStatus.COMPLETED }),
    jobRow({ id: 'job-revoked', job_type: TYPE, token_version: 2 }),
  ]);
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === TEST_IDS.serviceAccount ? users.serviceAccount() : null,
  );
  state.getSession.mockReset();
  state.getSession.mockImplementation(async () => ({ get: () => undefined }));
  state.dbGetSite.mockReset().mockResolvedValue({
    id: 'site-1',
    name: 'test-site',
    private: true,
    restricted: true,
    metadata: { title: 'Test Site' },
  });
  state.dbGetSubmission
    .mockReset()
    .mockImplementation(async ({ id }: { id: string }) =>
      id === 'sub-1' ? { id: 'sub-1', site_id: 'site-1', work_id: 'work-1', versions: [] } : null,
    );
  state.dbGetWork
    .mockReset()
    .mockImplementation(async (id: string) =>
      id === 'work-1' ? { id: 'work-1', versions: [] } : null,
    );
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    spies[level] = vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('withAPISubmissionContext with a job token', () => {
  test('a job token holding the status grant on the submission gets its site, submission and work, with no user', async () => {
    const token = await machine.jobToken(JOB, { profile: STATUS_PROFILE });
    const ctx = await withAPISubmissionContext(args(token), SCOPES, OPTS);
    expect(ctx).toBeInstanceOf(SubmissionContext);
    expect(ctx.authorized.job).toBe(true);
    expect(ctx.authorized.handshake).toBe(false);
    expect(ctx.user).toBeUndefined();
    expect(ctx.$jobPrincipal?.jobId).toBe('job-1');
    expect(ctx.site.id).toBe('site-1');
    expect(ctx.submission.id).toBe('sub-1');
    expect(ctx.work.id).toBe('work-1');
    // A job token never reads the session cookie or a user row
    expect(state.getSession).not.toHaveBeenCalled();
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });

  test('a job token for another submission is 403, before the site or the submission is looked up', async () => {
    const token = await machine.jobToken(
      { ...JOB, submissionId: 'sub-2' },
      { profile: STATUS_PROFILE },
    );
    expect(await statusOf(withAPISubmissionContext(args(token), SCOPES, OPTS))).toBe(403);
    // The same 403 for a submission that does not exist
    expect(await statusOf(withAPISubmissionContext(args(token, 'sub-missing'), SCOPES, OPTS))).toBe(
      403,
    );
    expect(state.dbGetSite).not.toHaveBeenCalled();
    expect(state.dbGetSubmission).not.toHaveBeenCalled();
  });

  test('a job token without a submission detail is 403', async () => {
    const token = await machine.jobToken(
      { ...JOB, submissionId: undefined },
      { profile: STATUS_PROFILE },
    );
    expect(await statusOf(withAPISubmissionContext(args(token), SCOPES, OPTS))).toBe(403);
    expect(state.dbGetSubmission).not.toHaveBeenCalled();
  });

  test('a route that names no job scope gives a job token nothing (403)', async () => {
    const token = await machine.jobToken(JOB, { profile: STATUS_PROFILE });
    const { jobScope: _unused, ...withoutScope } = OPTS;
    expect(await statusOf(withAPISubmissionContext(args(token), SCOPES, withoutScope))).toBe(403);
  });

  test('a route that has not opted in refuses a job token (401)', async () => {
    const token = await machine.jobToken(JOB, { profile: STATUS_PROFILE });
    expect(
      await statusOf(withAPISubmissionContext(args(token), SCOPES, { allowHandshake: true })),
    ).toBe(401);
    expect(await statusOf(withAPISubmissionContext(args(token), SCOPES))).toBe(401);
  });

  test("an extension's job type verifies only when the route passes the extension jobs", async () => {
    const token = await machine.jobToken(JOB, { profile: STATUS_PROFILE });
    const { extensionJobs: _unused, ...withoutJobs } = OPTS;
    expect(await statusOf(withAPISubmissionContext(args(token), SCOPES, withoutJobs))).toBe(401);
  });

  test('a finished, revoked, expired or untrusted token is a bare 401', async () => {
    const tokens = [
      await machine.jobToken({ ...JOB, id: 'job-done' }, { profile: STATUS_PROFILE }),
      await machine.jobToken({ ...JOB, id: 'job-revoked' }, { profile: STATUS_PROFILE }),
      await machine.jobToken(JOB, {
        profile: STATUS_PROFILE,
        now: Math.floor(Date.now() / 1000) - 7200,
      }),
      await machine.jobToken(JOB, { profile: STATUS_PROFILE, key: 'other' }),
    ];
    for (const token of tokens) {
      expect(await statusOf(withAPISubmissionContext(args(token), SCOPES, OPTS))).toBe(401);
    }
    expect(state.dbGetSubmission).not.toHaveBeenCalled();
  });

  test('the legacy handshake branch is unchanged with the job token opt-in on', async () => {
    const handshake = legacy.jobToken('job-1', TYPE);
    const ctx = await withAPISubmissionContext(args(handshake), SCOPES, OPTS);
    expect(ctx.authorized.handshake).toBe(true);
    expect(ctx.authorized.job).toBe(false);
    expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
    expect(ctx.submission.id).toBe('sub-1');
  });

  test('no line carries the token', async () => {
    const token = await machine.jobToken(
      { ...JOB, submissionId: 'sub-2' },
      { profile: STATUS_PROFILE },
    );
    await caught(() => withAPISubmissionContext(args(token), SCOPES, OPTS));
    const done = await machine.jobToken({ ...JOB, id: 'job-done' }, { profile: STATUS_PROFILE });
    await caught(() => withAPISubmissionContext(args(done), SCOPES, OPTS));
    for (const line of lines()) {
      expect(line).not.toContain(token);
      expect(line).not.toContain(done);
      expect(line).not.toContain(PATH + '?');
    }
  });
});
