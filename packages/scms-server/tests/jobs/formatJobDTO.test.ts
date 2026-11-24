/* eslint-disable import/no-extraneous-dependencies */
/**
 * The job DTO never carries a preview signature.
 *
 * On `GET /v1/jobs/:jobId` and on the PATCH response, `results` is returned as stored, whoever
 * wrote it, and nothing is signed, for every caller: the owner, a system admin, site staff and
 * the job's own handshake. Preview links are signed only where the submission comes from the
 * database (the version whose `job_id` is the job, on `/build`; magic links; the site admin
 * page).
 *
 * Callers arrive through the real `withContext` with real signed credentials from
 * `@curvenote/scms-server/testing` (a CLI session token, a session cookie, a job handshake).
 * `createPreviewToken` is the real function, wrapped in a spy so the tests can see it is never
 * called. Only the config, the session store and the database are faked.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus, SiteRole, SystemRole } from '@curvenote/scms-db';
import { argsFor, legacy, testConfig, userToken, users } from '../../src/testing/index.js';
import type { HandshakeRouteGuardMode } from '../../src/backend/handshake-guard.server.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Record<string, any>>(),
  jobs: new Map<string, Record<string, any>>(),
  versions: new Map<string, Record<string, any>>(),
}));

const previewSpy = vi.hoisted(() => ({ create: undefined as any }));

function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  const keys = Object.keys(where);
  if (keys.length === 0) return false;
  return keys.every((key) => row[key] === where[key]);
}

function findIn(map: Map<string, Row>, where: Row | undefined) {
  return [...map.values()].find((row) => matches(row, where)) ?? null;
}

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => db.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async (cookie?: string | null) => {
      const userId = cookie?.match(/session=([^;]+)/)?.[1];
      return { get: (key: string) => (key === 'user' && userId ? { userId } : undefined) };
    }),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.users.get(where.id) ?? null),
    },
    job: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => findIn(db.jobs, where)),
      findFirst: vi.fn(async ({ where }: { where: Row }) => findIn(db.jobs, where)),
    },
    submissionVersion: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => findIn(db.versions, where)),
      findFirst: vi.fn(async ({ where }: { where: Row }) => findIn(db.versions, where)),
    },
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
// The real minting function, observed
vi.mock('../../src/backend/sign.previews.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  previewSpy.create = vi.fn(actual.createPreviewToken);
  return { ...actual, createPreviewToken: previewSpy.create };
});
// The PATCH path's write and terminal side effects (proven elsewhere); the row it returns is the
// stored job after the update
vi.mock('../../src/backend/jobs/handlers/db.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  const write = async (id: string, data: Row) => {
    const row = db.jobs.get(id)!;
    const next = { ...row, ...data, results: data.results ?? row.results };
    db.jobs.set(id, next);
    return next;
  };
  return { ...actual, dbUpdateJob: vi.fn(write), dbUpdateJobIfStatus: vi.fn(write) };
});
vi.mock('../../src/backend/jobs/run/onJobTerminal.server.js', () => ({
  onJobTerminal: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/loaders/jobs/recordConverterTaskTerminalActivity.server.js', () => ({
  recordConverterTaskTerminalActivity: vi.fn(async () => undefined),
}));

import { withContext } from '../../src/backend/context.server.js';
import * as jobs from '../../src/backend/loaders/jobs/index.js';
import { formatJobDTO } from '../../src/backend/loaders/jobs/get.server.js';

const SITE = { id: 'site-1', name: 'test-site' };
const JOB_ID = 'job-check-1';
const OPT_IN = { allowJobHandshake: true };

/** A COMPLETED CHECK job with payload.journal and results.submissionId. */
function addCompletedCheckJob(
  opts: { job_type?: string; invoked_by_id?: string | null; results?: Row } = {},
) {
  const row = {
    id: JOB_ID,
    job_type: opts.job_type ?? 'CHECK',
    status: JobStatus.COMPLETED,
    invoked_by_id: opts.invoked_by_id === undefined ? 'owner' : opts.invoked_by_id,
    payload: { journal: SITE.name, source: { repo: 'github.com/a/b' } },
    results: opts.results ?? {
      submissionId: 'victim-submission',
      checks: { report: [{ id: 'check-1', status: 'pass' }] },
    },
    messages: ['done'],
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:05:00.000Z',
  };
  db.jobs.set(row.id, row);
  return row;
}

function userRow(
  id: string,
  opts: { system_role?: SystemRole; site_roles?: [Row, SiteRole][] } = {},
) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    session_version: 0,
    disabled: false,
    pending: false,
    ready_for_approval: false,
    site_roles: (opts.site_roles ?? []).map(([site, role]) => ({
      id: `sr-${id}-${site.id}`,
      user_id: id,
      site_id: site.id,
      role,
      site,
    })),
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
}

const bearer = (token: string) => `Bearer ${token}`;

const as = {
  ownerToken: () =>
    withContext(
      argsFor('GET', `/v1/jobs/${JOB_ID}`, {
        authorization: bearer(userToken(db.users.get('owner') as any)),
      }),
      OPT_IN,
    ),
  cookie: (userId: string) =>
    withContext(argsFor('GET', `/v1/jobs/${JOB_ID}`, { cookie: `session=${userId}` }), OPT_IN),
  handshake: () =>
    withContext(
      argsFor('PATCH', `/v1/jobs/${JOB_ID}`, {
        authorization: bearer(legacy.jobToken(JOB_ID, 'CHECK')),
      }),
      OPT_IN,
    ),
};

function expectNoSignature(dto: Row) {
  const results = dto.results as Row;
  expect(results.signature, 'results.signature').toBeUndefined();
  expect('signature' in results, 'no signature key in results').toBe(false);
  expect(previewSpy.create).not.toHaveBeenCalled();
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.jobs.clear();
  db.versions.clear();
  db.users.set('sa-1', users.serviceAccount());
  db.users.set('owner', userRow('owner'));
  db.users.set('admin', userRow('admin', { system_role: SystemRole.ADMIN }));
  db.users.set('staff', userRow('staff', { site_roles: [[SITE, SiteRole.MEMBER]] }));
  previewSpy.create.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatJobDTO', () => {
  test('job DTO never carries a preview signature (COMPLETED CHECK job, payload.journal, results.submissionId)', async () => {
    const row = addCompletedCheckJob();
    const ctx = await as.ownerToken();
    const dto = formatJobDTO(ctx, row as any) as Row;
    expectNoSignature(dto);
  });

  test('results are returned as stored: what the check worker reported is kept', async () => {
    const row = addCompletedCheckJob();
    const ctx = await as.ownerToken();
    const dto = formatJobDTO(ctx, row as any) as Row;
    expect(dto.results).toMatchObject({
      submissionId: 'victim-submission',
      checks: { report: [{ id: 'check-1', status: 'pass' }] },
    });
    expect(dto.payload).toEqual(row.payload);
  });

  test('the job DTO does not expose token_version', async () => {
    const row = { ...addCompletedCheckJob(), token_version: 7 };
    const ctx = await as.ownerToken();
    const dto = formatJobDTO(ctx, row as any) as Row;
    expect(dto).not.toHaveProperty('token_version');
    expect(JSON.stringify(dto)).not.toContain('token_version');
  });

  test('the job DTO does not expose token_details', async () => {
    const row = {
      ...addCompletedCheckJob(),
      token_details: {
        ver: 1,
        authorization_details: [{ type: 'job', id: JOB_ID, actions: ['update'] }],
      },
    };
    const ctx = await as.ownerToken();
    const dto = formatJobDTO(ctx, row as any) as Row;
    expect(dto).not.toHaveProperty('token_details');
    expect(JSON.stringify(dto)).not.toContain('token_details');
    expect(JSON.stringify(dto)).not.toContain('authorization_details');
  });

  test('a CLI_CHECK job with results.submissionId: results as stored, no signature key', async () => {
    const row = addCompletedCheckJob({ job_type: 'CLI_CHECK' });
    const ctx = await as.ownerToken();
    expectNoSignature(formatJobDTO(ctx, row as any) as Row);
  });
});

describe('GET /v1/jobs/:jobId (jobs.get): no reader gets a preview signature from a job', () => {
  test('the owner of a completed CHECK job whose results.submissionId they set gets no signature (CLI session token)', async () => {
    addCompletedCheckJob({ invoked_by_id: 'owner' });
    const ctx = await as.ownerToken();
    const access = await jobs.dbGetJobForAccess(JOB_ID);
    expect(await jobs.canReadJob(ctx, access!)).toBe(true);
    expectNoSignature((await jobs.get(ctx, JOB_ID)) as Row);
  });

  test.each([
    ['a system admin (cookie)', () => as.cookie('admin')],
    ['site staff of the job’s site (cookie)', () => as.cookie('staff')],
    ['the job’s own CHECK handshake (the check worker)', () => as.handshake()],
  ])('%s gets no signature', async (_who, makeCtx) => {
    addCompletedCheckJob({ invoked_by_id: null });
    // The job belongs to the staff member's site through a version's job_id
    db.versions.set('sv-1', {
      id: 'sv-1',
      job_id: JOB_ID,
      submission_id: 'sub-1',
      submission: { site: { name: SITE.name } },
    });
    const ctx = await makeCtx();
    expectNoSignature((await jobs.get(ctx, JOB_ID)) as Row);
  });
});

describe('PATCH /v1/jobs/:jobId response (jobs.update): no signature', () => {
  const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];

  test.each(MODES)(
    'the CHECK worker completing its job with results.submissionId gets no signature back (guard %s)',
    async (mode) => {
      db.config = testConfig({ api: { handshakeRouteGuard: mode } });
      addCompletedCheckJob({ invoked_by_id: null });
      db.jobs.set(JOB_ID, { ...db.jobs.get(JOB_ID)!, status: JobStatus.RUNNING, results: {} });
      const ctx = await as.handshake();
      const dto = (await jobs.update(ctx, JOB_ID, {
        status: JobStatus.COMPLETED,
        results: { submissionId: 'victim-submission' },
      } as any)) as Row;
      expect(dto.status).toBe(JobStatus.COMPLETED);
      expect(dto.results).toMatchObject({ submissionId: 'victim-submission' });
      expectNoSignature(dto);
    },
  );
});
