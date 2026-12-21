/* eslint-disable import/no-extraneous-dependencies */
/**
 * Who may read and who may update a job: an anonymous or unrelated caller cannot read it, and
 * being signed in is not enough to update it.
 *
 * `canReadJob` and `canUpdateJob` are called with a context from the real `withContext`, given a
 * real signed credential: a user session token (the CLI), a session cookie (the browser) or a job
 * handshake (a worker), from `@curvenote/scms-server/testing`. Nothing sets a private field on the
 * context. Only the config, the session store and the database are mocked; the database is a small
 * in-memory fake so it answers whichever lookup (`findUnique` or `findFirst`, by id or by
 * `job_id`) the implementation uses.
 *
 * A job belongs to a site only through the database: a submission version whose `job_id` is the
 * job (CLI builds), or the version named by `payload.submission_version_id` (transition jobs).
 * The route tests in platform/scms/app/routes/api/v1.jobs.$jobId.test.ts and
 * platform/scms/app/routes/build.$jobId.test.ts mock these helpers; this is the truth
 * table they stand in for.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import {
  argsFor,
  legacy,
  testConfig,
  userToken,
  users,
  TEST_IDS,
} from '../../src/testing/index.js';
import type { HandshakeRouteGuardMode } from '../../src/backend/handshake-guard.server.js';
import { system } from '@curvenote/scms-core/server';
import { ADMIN_SYSTEM_SCOPES } from '../../src/backend/adminScopes.js';
import {
  setAuthzEnforceForTests,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';

type Row = Record<string, any>;

/** A SystemRoleScope row a test sets for a role; the code default otherwise. */
const rowScopes = vi.hoisted(() => ({}) as Record<string, string[] | undefined>);

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Row>(),
  jobs: new Map<string, Row>(),
  sites: new Map<string, Row>(),
  submissions: new Map<string, Row>(),
  versions: new Map<string, Row>(),
}));

/** Matches a prisma `where` on the fields this fake knows; anything else matches nothing. */
function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  const keys = Object.keys(where);
  if (keys.length === 0) return false;
  return keys.every((key) => row[key] === where[key]);
}

function withSite(submission: Row | undefined) {
  if (!submission) return submission;
  return { ...submission, site: db.sites.get(submission.site_id) };
}

function withSubmission(version: Row | undefined) {
  if (!version) return null;
  return { ...version, submission: withSite(db.submissions.get(version.submission_id)) };
}

function findIn(map: Map<string, Row>, where: Row | undefined) {
  return [...map.values()].find((row) => matches(row, where));
}

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => db.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
// A browser session: the Cookie header `session=<userId>` is a signed-in session for that user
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
      findUnique: vi.fn(async ({ where }: { where: Row }) => findIn(db.jobs, where) ?? null),
      findFirst: vi.fn(async ({ where }: { where: Row }) => findIn(db.jobs, where) ?? null),
    },
    submissionVersion: {
      findUnique: vi.fn(async ({ where }: { where: Row }) =>
        withSubmission(findIn(db.versions, where)),
      ),
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        withSubmission(findIn(db.versions, where)),
      ),
    },
    submission: {
      findUnique: vi.fn(
        async ({ where }: { where: Row }) => withSite(findIn(db.submissions, where)) ?? null,
      ),
    },
    site: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => findIn(db.sites, where) ?? null),
    },
  })),
}));
vi.mock('../../src/backend/roles.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: rowScopes[role] ?? actual.getDefaultSystemRoleScopes(role),
      date_created: null,
      date_modified: null,
    })),
  };
});

import { withContext } from '../../src/backend/context.server.js';
import * as jobs from '../../src/backend/loaders/jobs/index.js';
import { assertHandshakeBoundToJob } from '../../src/backend/handshake-guard.server.js';

const OPT_IN = { allowJobHandshake: true };
const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];

const SITE = { id: 'site-1', name: 'test-site', title: 'Test Site' };
const OTHER_SITE = { id: 'site-2', name: 'other-site', title: 'Other Site' };

function siteRole(site: Row, role: SiteRole, userId: string) {
  return { id: `sr-${userId}-${site.id}`, user_id: userId, site_id: site.id, role, site };
}

function userRow(
  id: string,
  opts: {
    system_role?: SystemRole;
    disabled?: boolean;
    pending?: boolean;
    ready_for_approval?: boolean;
    site_roles?: [Row, SiteRole][];
    roleScopes?: string[];
  } = {},
) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    session_version: 0,
    disabled: opts.disabled ?? false,
    pending: opts.pending ?? false,
    ready_for_approval: opts.ready_for_approval ?? false,
    site_roles: (opts.site_roles ?? []).map(([site, role]) => siteRole(site, role, id)),
    work_roles: [],
    linkedAccounts: [],
    roles: opts.roleScopes
      ? [{ id: `ur-${id}`, role: { id: `role-${id}`, name: 'custom', scopes: opts.roleScopes } }]
      : [],
  };
}

function addUser(row: Row) {
  db.users.set(row.id, row);
  return row;
}

function addJob(
  id: string,
  job_type: string,
  opts: { invoked_by_id?: string | null; payload?: Row; status?: string } = {},
) {
  const row = {
    id,
    job_type,
    status: opts.status ?? 'RUNNING',
    invoked_by_id: opts.invoked_by_id ?? null,
    payload: opts.payload ?? {},
    results: {},
    messages: [],
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:00:00.000Z',
  };
  db.jobs.set(id, row);
  return row;
}

/** A submission version on `site`, optionally linked to a job by `job_id` (a CLI build). */
function addVersion(id: string, site: Row, job_id: string | null = null) {
  const submission = { id: `sub-${id}`, site_id: site.id, work_id: `work-${id}` };
  db.submissions.set(submission.id, submission);
  db.versions.set(id, { id, job_id, submission_id: submission.id });
}

const bearer = (token: string) => `Bearer ${token}`;

/** The context the opted-in `/v1/jobs/:jobId` route gets for each kind of caller. */
const as = {
  anonymous: (jobId: string) => withContext(argsFor('GET', `/v1/jobs/${jobId}`), OPT_IN),
  token: (userId: string, jobId: string) =>
    withContext(
      argsFor('PATCH', `/v1/jobs/${jobId}`, {
        authorization: bearer(userToken(db.users.get(userId) as any)),
      }),
      OPT_IN,
    ),
  cookie: (userId: string, jobId: string) =>
    withContext(argsFor('GET', `/v1/jobs/${jobId}`, { cookie: `session=${userId}` }), OPT_IN),
  handshake: (token: string, jobId: string) =>
    withContext(argsFor('PATCH', `/v1/jobs/${jobId}`, { authorization: bearer(token) }), OPT_IN),
};

async function accessRow(jobId: string) {
  const row = await jobs.dbGetJobForAccess(jobId);
  expect(row, `dbGetJobForAccess(${jobId})`).toBeTruthy();
  return row!;
}

/** Whether ctx may read / update the job, as the two helpers answer. */
async function access(ctx: any, jobId: string) {
  const job = await accessRow(jobId);
  return {
    read: await answer(() => jobs.canReadJob(ctx, job)),
    update: await answer(() => jobs.canUpdateJob(ctx, job)),
  };
}

/** true/false as returned; a thrown 401 or 403 counts as false (refused). */
async function answer(fn: () => unknown): Promise<boolean | unknown> {
  let thrown: unknown;
  try {
    return await fn();
  } catch (err) {
    thrown = err;
  }
  if (thrown instanceof Response && (thrown.status === 401 || thrown.status === 403)) return false;
  throw thrown;
}

beforeEach(() => {
  for (const role of Object.keys(rowScopes)) delete rowScopes[role];
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.jobs.clear();
  db.sites.clear();
  db.submissions.clear();
  db.versions.clear();
  db.sites.set(SITE.id, SITE);
  db.sites.set(OTHER_SITE.id, OTHER_SITE);
  addUser(users.serviceAccount());
  addUser(userRow('owner'));
  addUser(userRow('other'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('exports', () => {
  test('the access helpers are on the jobs namespace', () => {
    expect(typeof jobs.dbGetJobForAccess).toBe('function');
    expect(typeof jobs.canReadJob).toBe('function');
    expect(typeof jobs.canUpdateJob).toBe('function');
  });

  test('CLI_TRACKED_JOB_TYPES is exported and holds CLI_CHECK only', () => {
    const types = (jobs as Record<string, any>).CLI_TRACKED_JOB_TYPES as ReadonlySet<string>;
    expect(types).toBeInstanceOf(Set);
    expect([...types]).toEqual(['CLI_CHECK']);
  });
});

describe('dbGetJobForAccess', () => {
  test('returns the id, job type, owner and payload read from the database', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner', payload: { site: 'test-site' } });
    expect(await jobs.dbGetJobForAccess('job-1')).toMatchObject({
      id: 'job-1',
      job_type: 'CLI_CHECK',
      invoked_by_id: 'owner',
      payload: { site: 'test-site' },
    });
  });

  test('returns null for a job that does not exist', async () => {
    expect(await jobs.dbGetJobForAccess('no-such-job')).toBeNull();
  });
});

describe('who may read and update a job', () => {
  test('anonymous: read ✗, update ✗', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.anonymous('job-1');
    expect(ctx.user).toBeUndefined();
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
  });

  test('owner of a CLI_CHECK job (CLI user token): read ✓, update ✓', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.token('owner', 'job-1');
    expect(ctx.authorized.curvenote).toBe(true);
    expect(await access(ctx, 'job-1')).toEqual({ read: true, update: true });
  });

  test('owner of a CLI_CHECK job (browser session): read ✓', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.cookie('owner', 'job-1');
    expect((await access(ctx, 'job-1')).read).toBe(true);
  });

  test('owner of a CONVERTER_TASK job: read ✓, update ✗ (only CLI-tracked jobs are updated by their owner)', async () => {
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.token('owner', 'job-1');
    expect(await access(ctx, 'job-1')).toEqual({ read: true, update: false });
  });

  test('another signed-in user: read ✗, update ✗', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner' });
    addJob('job-unowned', 'CHECK', { invoked_by_id: null });
    const ctx = await as.token('other', 'job-1');
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
    expect(await access(ctx, 'job-unowned')).toEqual({ read: false, update: false });
  });

  test('system admin (system_role ADMIN, system:admin): read ✓, update ✓', async () => {
    addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.token('admin', 'job-1');
    expect(ctx.scopes).toContain('system:admin');
    expect(await access(ctx, 'job-1')).toEqual({ read: true, update: true });
  });

  // The admin branch asks system:jobs:read / system:jobs:manage as all grants
  // (userHasGlobalScope over jobs), not system:admin. job:read and job:update stay
  // role-unholdable, so the ADMIN list cannot hold them.
  test('explicit admin in general: scopes reads and updates any job through system:jobs:read and system:jobs:manage', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    try {
      addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
      addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
      const ctx = await as.token('admin', 'job-1');
      expect(await access(ctx, 'job-1')).toEqual({ read: true, update: true });
    } finally {
      setAuthzEnforceForTests(null);
    }
  });

  test.each([
    [system.jobs.read, { read: false, update: true }],
    [system.jobs.manage, { read: true, update: false }],
  ] as const)(
    'an admin whose row lacks %s, in general: scopes: %o; in bypass: read ✓, update ✓',
    async (missing, expected) => {
      rowScopes.ADMIN = ADMIN_SYSTEM_SCOPES.filter((scope) => scope !== missing);
      addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
      addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
      try {
        expect(await access(await as.token('admin', 'job-1'), 'job-1')).toEqual({
          read: true,
          update: true,
        });
        setAuthzEnforceForTests({ general: 'scopes' });
        expect(await access(await as.token('admin', 'job-1'), 'job-1')).toEqual(expected);
      } finally {
        setAuthzEnforceForTests(null);
      }
    },
  );

  test('system:admin alone (an ADMIN row with only it) in general: scopes: read ✗, update ✗', async () => {
    rowScopes.ADMIN = [system.admin];
    addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    setAuthzEnforceForTests({ general: 'scopes' });
    try {
      expect(await access(await as.token('admin', 'job-1'), 'job-1')).toEqual({
        read: false,
        update: false,
      });
    } finally {
      setAuthzEnforceForTests(null);
    }
  });

  test('with the shadow on, the explicit admin reading and updating a job records nothing', async () => {
    db.config = testConfig({ api: { handshakeRouteGuard: 'enforce', authzShadow: 'log' } });
    const found: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => found.push(record));
    try {
      addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
      addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
      expect(await access(await as.token('admin', 'job-1'), 'job-1')).toEqual({
        read: true,
        update: true,
      });
      expect(found.filter((r) => ['canReadJob', 'canUpdateJob'].includes(r.helper))).toEqual([]);
    } finally {
      setAuthzShadowSink(null);
    }
  });

  test('platform admin (app:platform:admin only, no system:admin): read ✗, update ✗', async () => {
    addUser(userRow('platform-admin', { roleScopes: ['app:platform:admin'] }));
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.token('platform-admin', 'job-1');
    expect(ctx.scopes).toContain('app:platform:admin');
    expect(ctx.scopes).not.toContain('system:admin');
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
  });

  test('site staff with site:submissions:read on the site of the version whose job_id is the job (build link): read ✓, update ✗', async () => {
    addUser(userRow('staff', { site_roles: [[SITE, SiteRole.MEMBER]] }));
    addJob('job-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    addVersion('sv-1', SITE, 'job-cli');
    const ctx = await as.cookie('staff', 'job-cli');
    expect(await access(ctx, 'job-cli')).toEqual({ read: true, update: false });
  });

  test('site staff on the site of payload.submission_version_id (a transition job another staff member started; the inbox poller): read ✓, update ✗', async () => {
    addUser(userRow('staff', { site_roles: [[SITE, SiteRole.ADMIN]] }));
    addUser(userRow('staff-who-started-it', { site_roles: [[SITE, SiteRole.ADMIN]] }));
    addVersion('sv-2', SITE);
    addJob('job-transition', 'DEPOSIT_TASK', {
      invoked_by_id: 'staff-who-started-it',
      payload: { site_id: SITE.id, submission_version_id: 'sv-2' },
    });
    const ctx = await as.cookie('staff', 'job-transition');
    expect(await access(ctx, 'job-transition')).toEqual({ read: true, update: false });
  });

  test('payload.submission_version_id of a job type a user creates over HTTP (CLI_CHECK) makes nobody a reader: the caller wrote it', async () => {
    addUser(userRow('staff', { site_roles: [[SITE, SiteRole.ADMIN]] }));
    addVersion('sv-2', SITE);
    addJob('job-cli', 'CLI_CHECK', {
      invoked_by_id: 'owner',
      payload: { submission_version_id: 'sv-2' },
    });
    const ctx = await as.cookie('staff', 'job-cli');
    expect(await access(ctx, 'job-cli')).toEqual({ read: false, update: false });
  });

  test('a CLI_CHECK job linked by SubmissionVersion.job_id is still read by that site’s staff, whatever its payload names', async () => {
    addUser(userRow('staff', { site_roles: [[SITE, SiteRole.ADMIN]] }));
    addVersion('sv-1', SITE, 'job-cli');
    addVersion('sv-2', OTHER_SITE);
    addJob('job-cli', 'CLI_CHECK', {
      invoked_by_id: 'owner',
      payload: { submission_version_id: 'sv-2' },
    });
    const ctx = await as.cookie('staff', 'job-cli');
    expect((await access(ctx, 'job-cli')).read).toBe(true);
  });

  test('member of a different site: read ✗, update ✗', async () => {
    addUser(userRow('staff-elsewhere', { site_roles: [[OTHER_SITE, SiteRole.ADMIN]] }));
    addJob('job-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    addVersion('sv-1', SITE, 'job-cli');
    addVersion('sv-2', SITE);
    addJob('job-transition', 'DEPOSIT_TASK', {
      invoked_by_id: 'owner',
      payload: { submission_version_id: 'sv-2' },
    });
    const ctx = await as.cookie('staff-elsewhere', 'job-cli');
    expect(await access(ctx, 'job-cli')).toEqual({ read: false, update: false });
    expect(await access(ctx, 'job-transition')).toEqual({ read: false, update: false });
  });

  test('a submitter on the job’s site (no site:submissions:read): read ✗', async () => {
    addUser(userRow('submitter', { site_roles: [[SITE, SiteRole.SUBMITTER]] }));
    addJob('job-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    addVersion('sv-1', SITE, 'job-cli');
    const ctx = await as.cookie('submitter', 'job-cli');
    expect((await access(ctx, 'job-cli')).read).toBe(false);
  });

  test('the site comes from the database, not the caller-written payload: staff of payload.site / payload.journal with no linked version: read ✗', async () => {
    addUser(userRow('staff', { site_roles: [[SITE, SiteRole.ADMIN]] }));
    addJob('job-cli', 'CLI_CHECK', {
      invoked_by_id: 'owner',
      payload: { site: SITE.name, journal: SITE.name, site_id: SITE.id },
    });
    const ctx = await as.cookie('staff', 'job-cli');
    expect((await access(ctx, 'job-cli')).read).toBe(false);
  });

  test('disabled owner: read ✗, update ✗', async () => {
    addUser(userRow('disabled-owner', { disabled: true }));
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'disabled-owner' });
    const ctx = await as.token('disabled-owner', 'job-1');
    expect(ctx.user?.id).toBe('disabled-owner');
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
  });

  test('pending owner: read ✗, update ✗', async () => {
    addUser(userRow('pending-owner', { pending: true }));
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'pending-owner' });
    const ctx = await as.token('pending-owner', 'job-1');
    expect(ctx.user?.id).toBe('pending-owner');
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
  });

  test('owner waiting for approval: read ✗, update ✗', async () => {
    addUser(userRow('awaiting-owner', { ready_for_approval: true }));
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'awaiting-owner' });
    const ctx = await as.token('awaiting-owner', 'job-1');
    expect(ctx.user?.id).toBe('awaiting-owner');
    expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
  });

  test('real handshake for this job: read ✓, update ✓', async () => {
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.handshake(legacy.jobToken('job-1', 'CONVERTER_TASK'), 'job-1');
    expect(ctx.authorized.handshake).toBe(true);
    expect(await access(ctx, 'job-1')).toEqual({ read: true, update: true });
  });

  test.each(MODES)(
    "a handshake for another job cannot read through the service account's admin scope (mode: %s)",
    async (mode) => {
      db.config = testConfig({ api: { handshakeRouteGuard: mode } });
      addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
      addJob('job-2', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
      const ctx = await as.handshake(legacy.jobToken('job-2', 'CONVERTER_TASK'), 'job-1');
      // The opted-in route runs as the service account, which holds system:admin
      expect(ctx.authorized.handshake).toBe(true);
      expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
      expect(ctx.scopes).toContain('system:admin');
      expect(await access(ctx, 'job-1')).toEqual({ read: false, update: false });
    },
  );

  test('a handshake for this job id minted for another job type is refused under enforce', async () => {
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.handshake(legacy.jobToken('job-1', 'CHECK'), 'job-1');
    const job = await accessRow('job-1');
    expect(await answer(() => jobs.canReadJob(ctx, job))).toBe(false);
    expect(await answer(() => jobs.canUpdateJob(ctx, job))).toBe(false);
  });

  test('disabled site staff (browser session): read ✗', async () => {
    addUser(userRow('disabled-staff', { disabled: true, site_roles: [[SITE, SiteRole.ADMIN]] }));
    addJob('job-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    addVersion('sv-1', SITE, 'job-cli');
    const ctx = await as.cookie('disabled-staff', 'job-cli');
    expect(ctx.user?.id).toBe('disabled-staff');
    expect((await access(ctx, 'job-cli')).read).toBe(false);
  });
});

describe('one log line for an aud mismatch on PATCH', () => {
  /**
   * PATCH /v1/jobs/:jobId checks the handshake's aud against the loaded job
   * (`assertHandshakeBoundToJob`), then asks `canUpdateJob`, which checks it again. The same
   * request must write one `[handshake-route-guard]` line, not two.
   */
  function audienceMismatchLines() {
    return vi
      .mocked(console.warn)
      .mock.calls.filter(
        ([tag, detail]) =>
          tag === '[handshake-route-guard]' &&
          (detail as Row | undefined)?.violation === 'audience_mismatch',
      );
  }

  test('log: checked by the route and then by canUpdateJob, the mismatch is logged once and the update allowed', async () => {
    db.config = testConfig({ api: { handshakeRouteGuard: 'log' } });
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.handshake(legacy.jobToken('job-1', 'CHECK'), 'job-1');
    const job = await accessRow('job-1');
    assertHandshakeBoundToJob(ctx, job);
    expect(jobs.canUpdateJob(ctx, job)).toBe(true);
    expect(audienceMismatchLines()).toHaveLength(1);
  });

  test('enforce: refused each time it is checked, and logged once', async () => {
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    const ctx = await as.handshake(legacy.jobToken('job-1', 'CHECK'), 'job-1');
    const job = await accessRow('job-1');
    expect(await answer(() => assertHandshakeBoundToJob(ctx, job))).toBe(false);
    expect(await answer(() => jobs.canUpdateJob(ctx, job))).toBe(false);
    expect(audienceMismatchLines()).toHaveLength(1);
  });

  test('another request with the same mismatch is logged again', async () => {
    db.config = testConfig({ api: { handshakeRouteGuard: 'log' } });
    addJob('job-1', 'CONVERTER_TASK', { invoked_by_id: 'owner' });
    for (let i = 0; i < 2; i++) {
      const ctx = await as.handshake(legacy.jobToken('job-1', 'CHECK'), 'job-1');
      jobs.canUpdateJob(ctx, await accessRow('job-1'));
    }
    expect(audienceMismatchLines()).toHaveLength(2);
  });
});
