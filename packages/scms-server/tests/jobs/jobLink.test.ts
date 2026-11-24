/* eslint-disable import/no-extraneous-dependencies */
/**
 * The link from a submission version to a job is checked when it is written.
 *
 * `POST /v1/sites/:site/submissions` and `POST .../submissions/:id/versions` take `job_id` from the
 * body, and the submission loaders connect it to the new version (`SubmissionVersion.job_id`).
 * `canReadJob` treats that link as proof the job belongs to the site, so the loaders write a
 * caller's `job_id` only when the job exists, the caller started it (`invoked_by_id`) and the CLI
 * drives it (`CLI_TRACKED_JOB_TYPES`); otherwise 403 and nothing is written. A job id that does
 * not exist gets the same 403 as another user's job, so the answer does not reveal which job ids
 * exist.
 *
 * Contexts come from the real `withContext` with real signed credentials
 * (`@curvenote/scms-server/testing`); the database is a small in-memory fake. The last describe
 * replays what `curvenote submit` does (curvenote-cli/src/submissions/submit.ts): POST /v1/jobs
 * (CLI_CHECK), PATCH RUNNING twice, POST the submission or a new version with `job_id`, PATCH
 * COMPLETED.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus, SiteRole, SystemRole } from '@curvenote/scms-db';
import {
  argsFor,
  caught,
  legacy,
  testConfig,
  userToken,
  users,
  TEST_IDS,
} from '../../src/testing/index.js';
import type { HandshakeRouteGuardMode } from '../../src/backend/handshake-guard.server.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Row>(),
  jobs: new Map<string, Row>(),
  sites: new Map<string, Row>(),
  submissions: new Map<string, Row>(),
  versions: new Map<string, Row>(),
  /** Every submission version the transaction client was asked to create. */
  created: [] as Row[],
}));

function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  const keys = Object.keys(where);
  if (keys.length === 0) return false;
  return keys.every((key) => row[key] === where[key]);
}

function findIn(map: Map<string, Row>, where: Row | undefined) {
  return [...map.values()].find((row) => matches(row, where));
}

/** The fields a prisma `select` asks for (one level), or the whole row. */
function pick(row: Row | undefined, select: Row | undefined) {
  if (!row) return null;
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
}

function withSubmission(version: Row | undefined) {
  if (!version) return null;
  const submission = db.submissions.get(version.submission_id);
  return {
    ...version,
    submission: submission && { ...submission, site: db.sites.get(submission.site_id) },
  };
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
vi.mock('../../src/backend/jobs/run/onJobTerminal.server.js', () => ({
  onJobTerminal: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/loaders/jobs/recordConverterTaskTerminalActivity.server.js', () => ({
  recordConverterTaskTerminalActivity: vi.fn(async () => undefined),
}));
vi.mock('../../src/workflow/utils.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetWorkflowForSubmission: vi.fn(async () => ({ initialState: 'PENDING' })),
}));

/** A job row the way prisma would write it; `update` honours a `status` filter in `where`. */
function jobDelegate() {
  return {
    findUnique: vi.fn(async ({ where, select }: { where: Row; select?: Row }) =>
      pick(findIn(db.jobs, { id: where.id }), select),
    ),
    findFirst: vi.fn(async ({ where }: { where: Row }) => findIn(db.jobs, where) ?? null),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const row = { messages: [], ...data };
      db.jobs.set(row.id, row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const row = db.jobs.get(where.id);
      const status = where.status as { in?: string[]; notIn?: string[] } | undefined;
      const statusOk =
        !status ||
        ((!status.notIn || !status.notIn.includes(row?.status)) &&
          (!status.in || status.in.includes(row?.status)));
      if (!row || !statusOk) {
        const { Prisma } = await import('@curvenote/scms-db');
        throw new Prisma.PrismaClientKnownRequestError('Record to update not found.', {
          code: 'P2025',
          clientVersion: 'test',
        });
      }
      if (data.status !== undefined) row.status = data.status;
      if (data.results !== undefined) row.results = data.results;
      if (data.messages?.push) row.messages = [...row.messages, data.messages.push];
      if (data.date_modified) row.date_modified = data.date_modified;
      return { ...row };
    }),
  };
}

/** The transaction client the submission loaders write through. */
function txClient() {
  return {
    workVersion: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => ({ work_id: `work-of-${where.id}` })),
    },
    submissionVersion: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        const id = data.id as string;
        const submissionId = data.submission?.connect?.id ?? `sub-${id}`;
        const site = data.submission?.create?.site?.connect?.name;
        const jobId = data.job?.connect?.id ?? null;
        db.created.push(data);
        if (!db.submissions.has(submissionId)) {
          const siteRow = [...db.sites.values()].find((s) => s.name === site);
          db.submissions.set(submissionId, { id: submissionId, site_id: siteRow?.id });
        }
        db.versions.set(id, { id, job_id: jobId, submission_id: submissionId });
        return {
          id,
          status: data.status,
          submission_id: submissionId,
          work_version: { work_id: 'work-1', title: 'T' },
          submission: {
            id: submissionId,
            kind: { id: 'kind-1', name: 'Article' },
            collection: { id: 'col-1', name: 'Articles' },
            versions: [
              { id, status: data.status, work_version: { work_id: 'work-1', title: 'T' } },
            ],
          },
        };
      }),
    },
    activity: { create: vi.fn(async () => ({ id: 'activity-1' })) },
  };
}

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.users.get(where.id) ?? null),
    },
    job: jobDelegate(),
    submissionVersion: {
      findUnique: vi.fn(async ({ where }: { where: Row }) =>
        withSubmission(findIn(db.versions, where)),
      ),
      findFirst: vi.fn(async ({ where }: { where: Row }) =>
        withSubmission(findIn(db.versions, where)),
      ),
    },
    $transaction: vi.fn(async (fn: any) =>
      fn({ job: jobDelegate(), linkedJob: { create: vi.fn() } }),
    ),
  })),
}));

import { withContext } from '../../src/backend/context.server.js';
import * as jobs from '../../src/backend/loaders/jobs/index.js';
import { createReturningVersion } from '../../src/backend/loaders/sites/submissions/create.server.js';
import createVersion from '../../src/backend/loaders/sites/submissions/versions/create.server.js';

const SITE = { id: 'site-1', name: 'test-site', title: 'Test Site' };
const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];

function userRow(
  id: string,
  opts: {
    system_role?: SystemRole;
    disabled?: boolean;
    pending?: boolean;
    siteRole?: SiteRole;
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
    ready_for_approval: false,
    site_roles: opts.siteRole
      ? [{ id: `sr-${id}`, user_id: id, site_id: SITE.id, role: opts.siteRole, site: SITE }]
      : [],
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
}

function addUser(row: Row) {
  db.users.set(row.id, row);
  return row;
}

function addJob(
  id: string,
  job_type: string,
  opts: { invoked_by_id?: string | null; status?: string } = {},
) {
  const row = {
    id,
    job_type,
    status: opts.status ?? JobStatus.RUNNING,
    invoked_by_id: opts.invoked_by_id === undefined ? 'owner' : opts.invoked_by_id,
    payload: {},
    results: {},
    messages: [],
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:00:00.000Z',
  };
  db.jobs.set(id, row);
  return row;
}

const bearer = (token: string) => `Bearer ${token}`;
const SUBMISSIONS_PATH = `/v1/sites/${SITE.name}/submissions`;

/** The context `POST /v1/sites/:site/submissions` gets for each kind of caller (no opt-in). */
const as = {
  anonymous: () => withContext(argsFor('POST', SUBMISSIONS_PATH)),
  token: (userId: string) =>
    withContext(
      argsFor('POST', SUBMISSIONS_PATH, {
        authorization: bearer(userToken(db.users.get(userId) as any)),
      }),
    ),
  cookie: (userId: string) =>
    withContext(argsFor('POST', SUBMISSIONS_PATH, { cookie: `session=${userId}` })),
  handshake: (token: string) =>
    withContext(argsFor('POST', SUBMISSIONS_PATH, { authorization: bearer(token) })),
};

/** A site context as `withSecureSiteContext` leaves it: the context plus the site. */
function onSite<T extends object>(ctx: T) {
  return Object.assign(ctx, { site: { ...SITE } }) as any;
}

async function mayLink(ctx: any, jobId: string) {
  return jobs.canLinkJobToSubmissionVersion(ctx, jobId);
}

/** The status of the Response the check throws, or 'ok'. */
async function linkCheck(ctx: any, jobId: string) {
  const thrown = await caught(() => jobs.assertCanLinkJobToSubmissionVersion(ctx, jobId));
  if (thrown === undefined) return 'ok';
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.jobs.clear();
  db.sites.clear();
  db.submissions.clear();
  db.versions.clear();
  db.created = [];
  db.sites.set(SITE.id, SITE);
  addUser(users.serviceAccount());
  addUser(userRow('owner', { siteRole: SiteRole.SUBMITTER }));
  addUser(userRow('mallory', { siteRole: SiteRole.SUBMITTER }));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('who may link a job to a new submission version', () => {
  test('the owner of a CLI_CHECK job (the CLI, user token) may link it', async () => {
    addJob('cli-job', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.token('owner');
    expect(await mayLink(ctx, 'cli-job')).toBe(true);
    expect(await linkCheck(ctx, 'cli-job')).toBe('ok');
  });

  test('the owner of a CLI_CHECK job (browser session) may link it', async () => {
    addJob('cli-job', 'CLI_CHECK', { invoked_by_id: 'owner' });
    expect(await mayLink(await as.cookie('owner'), 'cli-job')).toBe(true);
  });

  test('another user’s CLI_CHECK job cannot be linked (403)', async () => {
    addJob('victim-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.token('mallory');
    expect(await mayLink(ctx, 'victim-cli')).toBe(false);
    expect(await linkCheck(ctx, 'victim-cli')).toBe(403);
  });

  test.each(['CONVERTER_TASK', 'PUBLISH', 'PMC_DEPOSIT_FTP', 'CHECK', 'cli_check'])(
    'a %s job cannot be linked, even by the user who started it (403)',
    async (jobType) => {
      addJob('job-x', jobType, { invoked_by_id: 'owner' });
      const ctx = await as.token('owner');
      expect(await mayLink(ctx, 'job-x')).toBe(false);
      expect(await linkCheck(ctx, 'job-x')).toBe(403);
    },
  );

  test('a job no user started (a server job) cannot be linked (403)', async () => {
    addJob('server-job', 'CLI_CHECK', { invoked_by_id: null });
    expect(await linkCheck(await as.token('owner'), 'server-job')).toBe(403);
  });

  test('a job id that does not exist is the same 403 as another user’s job (no existence oracle)', async () => {
    addJob('victim-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = await as.token('mallory');
    const missing = await caught(() => jobs.assertCanLinkJobToSubmissionVersion(ctx, 'no-such'));
    const others = await caught(() => jobs.assertCanLinkJobToSubmissionVersion(ctx, 'victim-cli'));
    expect(missing).toBeInstanceOf(Response);
    expect(others).toBeInstanceOf(Response);
    expect((missing as Response).status).toBe(403);
    expect((others as Response).status).toBe(403);
    expect((missing as Response).statusText).toBe((others as Response).statusText);
    expect(await (missing as Response).text()).toBe(await (others as Response).text());
  });

  test('a system admin may not link a CLI job another user started (owner only)', async () => {
    addUser(userRow('admin', { system_role: SystemRole.ADMIN }));
    addJob('cli-job', 'CLI_CHECK', { invoked_by_id: 'owner' });
    expect(await linkCheck(await as.token('admin'), 'cli-job')).toBe(403);
  });

  test('anonymous: 403', async () => {
    addJob('cli-job', 'CLI_CHECK', { invoked_by_id: 'owner' });
    expect(await linkCheck(await as.anonymous(), 'cli-job')).toBe(403);
  });

  test.each([{ disabled: true }, { pending: true }])(
    'an owner who is %o may not link (403)',
    async (flags) => {
      addUser(userRow('flagged', flags));
      addJob('cli-job', 'CLI_CHECK', { invoked_by_id: 'flagged' });
      expect(await linkCheck(await as.cookie('flagged'), 'cli-job')).toBe(403);
    },
  );

  test.each(MODES.filter((m) => m !== 'enforce'))(
    'a handshake (mode %s: it runs as the service account) may not link, even a CLI_CHECK job the service account started',
    async (mode) => {
      db.config = testConfig({ api: { handshakeRouteGuard: mode } });
      addJob('sa-cli', 'CLI_CHECK', { invoked_by_id: TEST_IDS.serviceAccount });
      const ctx = await as.handshake(legacy.jobToken('sa-cli', 'CLI_CHECK'));
      expect(ctx.authorized.handshake).toBe(true);
      expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
      expect(await mayLink(ctx, 'sa-cli')).toBe(false);
      expect(await linkCheck(ctx, 'sa-cli')).toBe(403);
    },
  );
});

describe('the submission loaders write a caller’s job_id only after the check', () => {
  test('a new submission linking another user’s job is 403, and nothing is written', async () => {
    addJob('victim-cli', 'CLI_CHECK', { invoked_by_id: 'owner' });
    const ctx = onSite(await as.token('mallory'));
    const tx = txClient();
    const thrown = await caught(() =>
      createReturningVersion(
        ctx,
        [],
        'wv-1',
        'kind-1',
        false,
        'victim-cli',
        'col-1',
        undefined,
        undefined,
        tx as any,
      ),
    );
    expect((thrown as Response)?.status).toBe(403);
    expect(tx.submissionVersion.create).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
    expect([...db.versions.values()].some((v) => v.job_id === 'victim-cli')).toBe(false);
  });

  test('a new version linking another user’s job is 403, and nothing is written', async () => {
    addJob('victim-pub', 'PUBLISH', { invoked_by_id: 'owner' });
    const ctx = onSite(await as.token('mallory'));
    const tx = txClient();
    const thrown = await caught(() =>
      createVersion(ctx, [], 'sub-1', 'wv-2', 'victim-pub', undefined, undefined, tx as any),
    );
    expect((thrown as Response)?.status).toBe(403);
    expect(tx.submissionVersion.create).not.toHaveBeenCalled();
    expect(tx.activity.create).not.toHaveBeenCalled();
  });

  test('a job id that does not exist: 403 and nothing written (not a database error)', async () => {
    const ctx = onSite(await as.token('owner'));
    const tx = txClient();
    const thrown = await caught(() =>
      createVersion(ctx, [], 'sub-1', 'wv-2', 'no-such-job', undefined, undefined, tx as any),
    );
    expect((thrown as Response)?.status).toBe(403);
    expect(tx.submissionVersion.create).not.toHaveBeenCalled();
  });

  test('no job_id: no job lookup, and the version is written without a link (works create, the app)', async () => {
    const ctx = onSite(await as.token('owner'));
    const tx = txClient();
    const created = await createReturningVersion(
      ctx,
      [],
      'wv-1',
      'kind-1',
      false,
      undefined,
      'col-1',
      undefined,
      undefined,
      tx as any,
    );
    expect(created.id).toBeTruthy();
    expect(tx.submissionVersion.create).toHaveBeenCalledOnce();
    expect(db.created[0].job).toBeUndefined();
  });
});

describe('dbGetJobForAccess', () => {
  test('selects the status and dates too (the /build status-only page is built from it)', async () => {
    addJob('job-1', 'CLI_CHECK', { invoked_by_id: 'owner', status: JobStatus.COMPLETED });
    expect(await jobs.dbGetJobForAccess('job-1')).toEqual({
      id: 'job-1',
      job_type: 'CLI_CHECK',
      invoked_by_id: 'owner',
      payload: {},
      status: JobStatus.COMPLETED,
      date_created: '2026-11-13T00:00:00.000Z',
      date_modified: '2026-11-13T00:00:00.000Z',
    });
  });
});

describe('CLI flow: what `curvenote submit` does still works', () => {
  /** POST /v1/jobs as `postNewCliCheckJob` sends it: the route sets invoked_by_id. */
  async function postCliCheckJob(userId: string, jobId: string) {
    const { enqueueAndDispatchJob } =
      await import('../../src/backend/jobs/enqueue/enqueueAndDispatchJob.server.js');
    await enqueueAndDispatchJob({
      job_id: jobId,
      job_type: 'CLI_CHECK',
      payload: { site: SITE.name, key: 'my-key', source: {} },
      results: { checks: {} },
      invoked_by_id: userId,
    });
  }

  /** PATCH /v1/jobs/:id as `patchUpdateCliCheckJob` sends it (owner, user token). */
  async function patchJob(ctx: any, jobId: string, status: JobStatus, message: string) {
    return jobs.update(ctx, jobId, { status, message, results: {} }, [], {
      notIn: [JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED],
    });
  }

  async function staffCanRead(jobId: string) {
    addUser(userRow('staff', { siteRole: SiteRole.ADMIN }));
    const staff = await withContext(
      argsFor('GET', `/v1/jobs/${jobId}`, { cookie: 'session=staff' }),
      { allowJobHandshake: true },
    );
    const row = await jobs.dbGetJobForAccess(jobId);
    return jobs.canReadJob(staff, row!);
  }

  test.each([false, true])(
    'new submission (draft: %s): POST job, PATCH RUNNING twice, POST submission with job_id, PATCH COMPLETED',
    async (draft) => {
      const ctx = onSite(await as.token('owner'));
      await postCliCheckJob('owner', 'cli-1');
      expect(db.jobs.get('cli-1')).toMatchObject({ invoked_by_id: 'owner', status: 'QUEUED' });

      await patchJob(ctx, 'cli-1', JobStatus.RUNNING, 'Uploading work files to cdn');
      await patchJob(ctx, 'cli-1', JobStatus.RUNNING, 'Creating new work and submission entry');

      const tx = txClient();
      const created = await createReturningVersion(
        ctx,
        [],
        'wv-1',
        'kind-1',
        draft,
        'cli-1',
        'col-1',
        undefined,
        undefined,
        tx as any,
      );
      expect(tx.submissionVersion.create).toHaveBeenCalledOnce();
      expect(db.created[0].job).toEqual({ connect: { id: 'cli-1' } });
      expect(db.created[0].status).toBe(draft ? 'INCOMPLETE' : 'PENDING');
      expect(db.versions.get(created.id)?.job_id).toBe('cli-1');

      await patchJob(ctx, 'cli-1', JobStatus.COMPLETED, 'Submission completed');
      expect(db.jobs.get('cli-1')?.status).toBe(JobStatus.COMPLETED);

      // The build link (`/build/:job_id`) still opens the full report for the site's staff
      expect(await staffCanRead('cli-1')).toBe(true);
    },
  );

  test('new version on an existing submission: a fresh CLI_CHECK job per submit, linked to the new version', async () => {
    const ctx = onSite(await as.token('owner'));
    await postCliCheckJob('owner', 'cli-1');
    await createReturningVersion(
      ctx,
      [],
      'wv-1',
      'kind-1',
      false,
      'cli-1',
      'col-1',
      undefined,
      undefined,
      txClient() as any,
    );
    const submissionId = [...db.submissions.keys()][0];

    // A second `curvenote submit` creates its own job and links it to the new version
    await postCliCheckJob('owner', 'cli-2');
    await patchJob(ctx, 'cli-2', JobStatus.RUNNING, 'Uploading work files to cdn');
    const tx = txClient();
    const created = await createVersion(
      ctx,
      [],
      submissionId,
      'wv-2',
      'cli-2',
      undefined,
      undefined,
      tx as any,
    );
    expect(tx.submissionVersion.create).toHaveBeenCalledOnce();
    expect(db.versions.get(created.id)?.job_id).toBe('cli-2');
    await patchJob(ctx, 'cli-2', JobStatus.COMPLETED, 'Submission completed');
    expect(await staffCanRead('cli-2')).toBe(true);
  });

  test('a FAILED CLI job the owner started can still be linked (the check does not depend on status)', async () => {
    const ctx = onSite(await as.token('owner'));
    await postCliCheckJob('owner', 'cli-1');
    await patchJob(ctx, 'cli-1', JobStatus.FAILED, 'Submission from CLI failed');
    expect(await linkCheck(ctx, 'cli-1')).toBe('ok');
  });
});
