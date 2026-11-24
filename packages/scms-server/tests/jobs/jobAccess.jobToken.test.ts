/* eslint-disable import/no-extraneous-dependencies */
/**
 * `canReadJob` and `canUpdateJob` for a job token decide by its grants alone
 * (`job:read` / `job:update` on `{ kind: 'job', id }`) and never fall through to the user rules.
 * Contexts come from the real `withContext` given real tokens; a system admin's session cookie is
 * present throughout and must never count.
 *
 * The user rules (the authz shadow, the `system:jobs:*` admin branch and the helper modes) do
 * not apply to a job token: it is decided by its grants in every mode, reaches no admin branch,
 * and writes no shadow record.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  argsFor,
  jobRow,
  machine,
  memoryJobLookup,
  testConfig,
  testTokenProfile,
  users,
} from '../../src/testing/index.js';

const ADMIN = users.systemAdmin();

const state = vi.hoisted(() => ({
  config: undefined as any,
  lookup: undefined as any,
  userFindUnique: vi.fn(),
  getSession: vi.fn(),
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
    submissionVersion: { findUnique: vi.fn(async () => null) },
  })),
}));
vi.mock('../../src/backend/jobs/profiles/tokenVersion.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbJobTokenLookup: () => state.lookup,
}));

import { withContext } from '../../src/backend/context.server.js';
import {
  setAuthzEnforceForTests,
  setAuthzShadowSink,
} from '../../src/backend/authz/shadow.server.js';
import { canReadJob, canUpdateJob } from '../../src/backend/loaders/jobs/access.server.js';

function accessRow(id: string, invokedBy: string | null = ADMIN.id) {
  return {
    id,
    job_type: 'CONVERTER_TASK',
    invoked_by_id: invokedBy,
    payload: {},
    status: JobStatus.RUNNING,
    date_created: '2026-01-01T00:00:00.000Z',
    date_modified: '2026-01-01T00:00:00.000Z',
  };
}

async function jobCtx(opts: Parameters<typeof machine.jobToken>[1] = {}) {
  const token = await machine.jobToken(
    { id: 'job-1', type: 'CONVERTER_TASK', invokedBy: ADMIN.id },
    opts,
  );
  return withContext(
    argsFor('PATCH', '/v1/jobs/job-1', {
      authorization: `Bearer ${token}`,
      cookie: 'session=admin',
    }),
    { allowJobToken: true },
  );
}

beforeEach(() => {
  state.config = testConfig();
  state.lookup = memoryJobLookup([jobRow({ id: 'job-1' }), jobRow({ id: 'job-2' })]);
  state.userFindUnique.mockReset().mockImplementation(async () => ADMIN);
  state.getSession.mockReset().mockImplementation(async () => ({
    get: (key: string) => (key === 'user' ? { userId: ADMIN.id } : undefined),
  }));
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('job access for a job token', () => {
  test('canUpdateJob true for its own job, false for another', async () => {
    const ctx = await jobCtx();
    expect(canUpdateJob(ctx, accessRow('job-1'))).toBe(true);
    expect(canUpdateJob(ctx, accessRow('job-2'))).toBe(false);
  });

  test('canReadJob false (no profile grants job:read)', async () => {
    const ctx = await jobCtx();
    expect(await canReadJob(ctx, accessRow('job-1'))).toBe(false);
  });

  test('a token whose profile grants job:read reads its own job only', async () => {
    const ctx = await jobCtx({
      profile: testTokenProfile('CONVERTER_TASK', {
        details: (job) => [{ type: 'job', id: job.id, actions: ['read'] }],
      }),
    });
    expect(await canReadJob(ctx, accessRow('job-1'))).toBe(true);
    expect(await canReadJob(ctx, accessRow('job-2'))).toBe(false);
    expect(canUpdateJob(ctx, accessRow('job-1'))).toBe(false);
  });

  test('a job token never reaches the user rules (system admin cookie present)', async () => {
    const ctx = await jobCtx();
    expect(ctx.user).toBeUndefined();
    // The invoker is a system admin and owns every job here: neither counts for the token
    expect(canUpdateJob(ctx, accessRow('job-2', ADMIN.id))).toBe(false);
    expect(await canReadJob(ctx, accessRow('job-2', ADMIN.id))).toBe(false);
    expect(state.getSession).not.toHaveBeenCalled();
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });
});

describe('job access for a job token, with the shadow on and in every helper mode', () => {
  afterEach(() => {
    setAuthzEnforceForTests(null);
    setAuthzShadowSink(null);
  });

  test.each(['bypass', 'scopes'] as const)(
    '%s mode: grants alone decide, the system:jobs:* admin branch is never reached, and no shadow record is written',
    async (mode) => {
      state.config = { ...testConfig(), api: { ...testConfig().api, authzShadow: 'log' } };
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      const records: unknown[] = [];
      setAuthzShadowSink((record) => records.push(record));
      const ctx = await jobCtx();
      expect(ctx.user).toBeUndefined();
      expect(canUpdateJob(ctx, accessRow('job-1'))).toBe(true);
      // The invoker is a system admin (system:jobs:read and :manage) who owns job-2: neither counts
      expect(canUpdateJob(ctx, accessRow('job-2', ADMIN.id))).toBe(false);
      expect(await canReadJob(ctx, accessRow('job-1'))).toBe(false);
      expect(await canReadJob(ctx, accessRow('job-2', ADMIN.id))).toBe(false);
      expect(records).toEqual([]);
      expect(state.userFindUnique).not.toHaveBeenCalled();
    },
  );
});
