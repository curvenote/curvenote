/* eslint-disable import/no-extraneous-dependencies */
/**
 * PUT /v1/sites/:siteName/submissions/:submissionId/status with
 * a scoped job token. The route opts in (`allowJobToken`), the token must hold
 * `machine:submissions:status:write` on the submission the URL names (403 before any lookup), and
 * the status must be one of the states the token's submission detail names: the allowed states
 * come from the token, never from the request body. Every check the legacy handshake path runs
 * still runs (RUNNING job linked to the submission, refused job types, workflow state, publishing
 * state), and the change is attributed to the job's invoker.
 *
 * Real `withAPISubmissionContext`, `withContext` and `$updateSubmissionVersion` from the built
 * package, on real tokens from `@curvenote/scms-server/testing`. Only the app config, the database
 * (a small in-memory fake), the storage sync, the DTO and the Slack send are replaced. The job type
 * is a made-up worker type whose token profile a test extension registers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import type { TokenProfile } from '@curvenote/scms-core';
import {
  legacy,
  machine,
  serializeArgs,
  testConfig,
  testTokenProfile,
  users,
  TEST_IDS,
} from '@curvenote/scms-server/testing';

type Row = Record<string, any>;

const jobFindUnique = vi.fn();
const updateSubmissionVersion = vi.fn();
const syncSubmissionAssets = vi.fn();
const formatSubmissionDTO = vi.fn();

const TYPE = 'TEST_STATUS_JOB';
const JOB_ID = 'job-status';
const OWNER = 'owner-1';

/** The real exports of the built package, and the in-memory database the real code reads. */
const real = vi.hoisted(() => ({
  pkg: undefined as Record<string, any> | undefined,
  config: {} as Record<string, any>,
  users: new Map<string, Record<string, any>>(),
  activities: [] as Record<string, any>[],
  /** What the job token verifier reads (`dbJobTokenLookup`): id → job_type, status, version. */
  tokenRows: new Map<string, Record<string, any>>(),
  submissionLookups: [] as string[],
}));

vi.mock('@app-config/config', () => ({
  loadValidatedConfig: vi.fn(async () => ({ fullConfig: real.config, environment: 'test' })),
}));

vi.mock('@curvenote/scms-db', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  const clone = <T>(v: T): T => (v == null ? v : structuredClone(v));
  const emptyModel = {
    findUnique: async () => null,
    findFirst: async () => null,
    findMany: async () => [],
    count: async () => 0,
  };
  const SITE = { id: 'site-1', name: 'test-site', title: 'Test Site', metadata: {} };
  const known: Record<string, any> = {
    user: {
      findUnique: async ({ where }: { where: Row }) => clone(real.users.get(where.id) ?? null),
    },
    systemRoleScope: { findUnique: async () => null },
    job: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) => clone(real.tokenRows.get(where.id) ?? null),
    },
    site: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) =>
        where.name === SITE.name
          ? { ...SITE, submissionKinds: [], collections: [], domains: [], tags: [] }
          : null,
    },
    submission: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) => {
        real.submissionLookups.push(where.id);
        return where.id === 'sub-1'
          ? { id: 'sub-1', site_id: SITE.id, work_id: 'work-1', versions: [], activity: [] }
          : null;
      },
    },
    work: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) =>
        where.id === 'work-1' ? { id: 'work-1', versions: [] } : null,
    },
    submissionVersion: {
      ...emptyModel,
      update: async ({ where }: { where: Row }) => ({
        id: where.id,
        submission_id: 'sub-1',
        submission: { id: 'sub-1' },
      }),
    },
    activity: {
      ...emptyModel,
      create: async ({ data }: { data: Row }) => {
        real.activities.push(data);
        return { id: data.id };
      },
    },
  };
  const client: Record<string | symbol, any> = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') return undefined;
        if (prop === '$transaction') {
          return async (arg: unknown) =>
            typeof arg === 'function' ? arg(client) : Promise.all(arg as unknown[]);
        }
        if (typeof prop === 'string' && prop in known) return known[prop];
        return emptyModel;
      },
    },
  );
  return {
    ...actual,
    getLowLevelPrismaClient: vi.fn(() => client),
    getNamedLowLevelPrismaClient: vi.fn(() => client),
  };
});

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  real.pkg = actual;
  return {
    ...actual,
    getPrismaClient: vi.fn(async () => ({ job: { findUnique: jobFindUnique } })),
    $updateSubmissionVersion: updateSubmissionVersion,
    syncSubmissionAssets,
    StorageBackend: vi.fn(function StorageBackend() {
      return {};
    }),
    sites: {
      ...actual.sites,
      submissions: { ...actual.sites?.submissions, formatSubmissionDTO },
    },
  };
});

function workflowState(name: string, flags: { published?: boolean } = {}) {
  return {
    name,
    label: name,
    tags: [],
    authorOnly: false,
    inbox: false,
    visible: flags.published ?? false,
    published: flags.published ?? false,
  };
}

/**
 * A worker's profile with a submission detail: `status:write` on its submission, limited to the
 * states the job names (`ProfileJob.states`, built by the handler from database rows).
 */
const STATUS_PROFILE: TokenProfile = testTokenProfile(TYPE, {
  renewable: false,
  details: (profileJob) => [
    { type: 'job', id: profileJob.id, actions: ['update'] },
    ...(profileJob.submissionId
      ? [
          {
            type: 'submission' as const,
            id: profileJob.submissionId,
            actions: ['status:write'],
            ...(profileJob.states ? { states: profileJob.states } : {}),
          },
        ]
      : []),
  ],
});

const testExtension = vi.hoisted(() => ({ jobs: [] as Record<string, any>[] }));

vi.mock('../../extensions/server', () => ({
  extensions: [
    {
      id: 'test-workflows',
      getWorkflows: () => ({
        workflows: [
          {
            version: 1,
            name: 'TEST_STATUS_FLOW',
            label: 'Test status flow',
            initialState: 'DRAFT',
            states: Object.fromEntries(
              ['DRAFT', 'PENDING', 'TEST_DONE', 'TEST_FAILED', 'TEST_OTHER'].map((n) => [
                n,
                workflowState(n),
              ]),
            ),
            transitions: [],
          },
          {
            version: 1,
            name: 'TEST_PUBLISHING_FLOW',
            label: 'Test publishing flow',
            initialState: 'DRAFT',
            states: {
              DRAFT: workflowState('DRAFT'),
              TEST_DONE: workflowState('TEST_DONE', { published: true }),
            },
            transitions: [],
          },
        ],
      }),
      getJobs: () => testExtension.jobs,
    },
  ],
}));

const { action } = await import('./v1.sites.$siteName.submissions.$submissionId.status');

const STATES = ['TEST_DONE', 'TEST_FAILED'];

function job(
  opts: {
    status?: JobStatus;
    job_type?: string;
    submissionId?: string;
    workflow?: string;
    linked?: boolean;
  } = {},
) {
  return {
    id: JOB_ID,
    job_type: opts.job_type ?? TYPE,
    status: opts.status ?? JobStatus.RUNNING,
    invoked_by_id: OWNER,
    SubmissionVersion:
      opts.linked === false
        ? null
        : {
            id: 'sv-1',
            submission: {
              id: opts.submissionId ?? 'sub-1',
              submitted_by: { id: OWNER },
              collection: { workflow: opts.workflow ?? 'TEST_STATUS_FLOW' },
              site: { default_workflow: 'SIMPLE' },
            },
          },
  };
}

/** The job row both the verifier and the route read. */
function seedJob(row: ReturnType<typeof job>, tokenVersion = 1) {
  real.tokenRows.set(row.id, {
    id: row.id,
    job_type: row.job_type,
    status: row.status,
    token_version: tokenVersion,
  });
  jobFindUnique.mockResolvedValue(row);
}

/** A job token for the job, with the states and submission it names. */
function tokenFor(
  opts: {
    states?: string[] | null;
    submissionId?: string | null;
    type?: string;
    now?: number;
    key?: 'other';
  } = {},
) {
  return machine.jobToken(
    {
      id: JOB_ID,
      type: opts.type ?? TYPE,
      invokedBy: OWNER,
      submissionId: opts.submissionId === null ? undefined : (opts.submissionId ?? 'sub-1'),
      states: opts.states === null ? undefined : (opts.states ?? STATES),
    },
    {
      profile: opts.type ? { ...STATUS_PROFILE, jobType: opts.type } : STATUS_PROFILE,
      now: opts.now,
      key: opts.key,
    },
  );
}

/** The request scms-tasks `putStatus` sends: PUT, JSON, bearer, `{ status, userId }`. */
function workerPut(token: string, body: Record<string, unknown>, submissionId = 'sub-1') {
  return {
    params: { siteName: 'test-site', submissionId },
    request: new Request(
      `${TEST_IDS.origin}/v1/sites/test-site/submissions/${submissionId}/status`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      },
    ),
    context: {},
  } as never;
}

async function call(actionArgs: unknown): Promise<{ status: number }> {
  try {
    const response = (await action(actionArgs as any)) as Response;
    return { status: response.status };
  } catch (err) {
    if (!(err instanceof Response)) throw err;
    return { status: err.status };
  }
}

describe('PUT …/status with a job token', () => {
  const spies: ReturnType<typeof vi.spyOn>[] = [];

  function allLogs() {
    return spies.flatMap((spy) => spy.mock.calls.map((c: unknown[]) => serializeArgs(c)));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(real.config)) delete real.config[key];
    Object.assign(real.config, testConfig());
    real.users.clear();
    real.users.set(TEST_IDS.serviceAccount, users.serviceAccount());
    real.activities.length = 0;
    real.tokenRows.clear();
    real.submissionLookups.length = 0;
    testExtension.jobs.length = 0;
    testExtension.jobs.push({
      jobType: TYPE,
      handler: async () => undefined,
      tokenProfile: STATUS_PROFILE,
    });
    updateSubmissionVersion.mockImplementation((...a: unknown[]) =>
      real.pkg!.$updateSubmissionVersion(...a),
    );
    syncSubmissionAssets.mockResolvedValue(undefined);
    formatSubmissionDTO.mockResolvedValue({ id: 'sub-1' });
    spies.length = 0;
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      spies.push(vi.spyOn(console, level).mockImplementation(() => undefined));
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a job token sets a status it names (200), attributed to the job’s invoker', async () => {
    seedJob(job());
    const token = await tokenFor();
    const res = await call(workerPut(token, { status: 'TEST_DONE', userId: 'attacker-1' }));
    expect(res.status).toBe(200);
    expect(updateSubmissionVersion).toHaveBeenCalledWith(
      OWNER,
      'sv-1',
      expect.objectContaining({ status: 'TEST_DONE', jobId: JOB_ID }),
    );
    expect(real.activities).toHaveLength(1);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: OWNER } });
    expect(JSON.stringify(real.activities)).not.toContain('attacker-1');
  });

  it('the failure state the token names is accepted too (200)', async () => {
    seedJob(job());
    const res = await call(workerPut(await tokenFor(), { status: 'TEST_FAILED' }));
    expect(res.status).toBe(200);
    expect(real.activities[0].status).toBe('TEST_FAILED');
  });

  it('a job token cannot set a workflow state it does not name (403), and changes nothing', async () => {
    seedJob(job());
    for (const status of ['TEST_OTHER', 'PENDING', 'DRAFT']) {
      const res = await call(workerPut(await tokenFor(), { status }));
      expect(res.status, status).toBe(403);
    }
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
    expect(real.activities).toEqual([]);
    expect(syncSubmissionAssets).not.toHaveBeenCalled();
  });

  it('the allowed states come from the token, never from the body', async () => {
    seedJob(job());
    const res = await call(
      workerPut(await tokenFor(), { status: 'TEST_OTHER', states: ['TEST_OTHER'] }),
    );
    expect(res.status).toBe(403);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a job token for another submission → 403, before the submission is looked up', async () => {
    seedJob(job());
    const res = await call(
      workerPut(await tokenFor({ submissionId: 'sub-2' }), { status: 'TEST_DONE' }),
    );
    expect(res.status).toBe(403);
    expect(real.submissionLookups).toEqual([]);
    expect(jobFindUnique).not.toHaveBeenCalled();
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a token without a submission detail → 403', async () => {
    seedJob(job());
    const res = await call(
      workerPut(await tokenFor({ submissionId: null }), { status: 'TEST_DONE' }),
    );
    expect(res.status).toBe(403);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a submission detail that names no states sets none (403)', async () => {
    seedJob(job());
    const res = await call(workerPut(await tokenFor({ states: null }), { status: 'TEST_DONE' }));
    expect(res.status).toBe(403);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a named state that is a publishing state is still refused (403)', async () => {
    seedJob(job({ workflow: 'TEST_PUBLISHING_FLOW' }));
    const res = await call(workerPut(await tokenFor(), { status: 'TEST_DONE' }));
    expect(res.status).toBe(403);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a named state that is not a state of the workflow is still 400', async () => {
    seedJob(job());
    const res = await call(
      workerPut(await tokenFor({ states: ['NOT_A_STATE'] }), { status: 'NOT_A_STATE' }),
    );
    expect(res.status).toBe(400);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a job type in REFUSED_JOB_TYPES is still refused (403)', async () => {
    seedJob(job({ job_type: 'CONVERTER_TASK' }));
    const token = await tokenFor({ type: 'CONVERTER_TASK' });
    const res = await call(workerPut(token, { status: 'TEST_DONE' }));
    expect(res.status).toBe(403);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a job that is QUEUED, or linked to another submission or none, is 401', async () => {
    for (const row of [
      job({ status: JobStatus.QUEUED }),
      job({ submissionId: 'sub-other' }),
      job({ linked: false }),
    ]) {
      seedJob(row);
      const res = await call(workerPut(await tokenFor(), { status: 'TEST_DONE' }));
      expect(res.status).toBe(401);
    }
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a finished, revoked, expired or untrusted token is a bare 401', async () => {
    seedJob(job({ status: JobStatus.COMPLETED }));
    expect((await call(workerPut(await tokenFor(), { status: 'TEST_DONE' }))).status).toBe(401);
    seedJob(job(), 2);
    expect((await call(workerPut(await tokenFor(), { status: 'TEST_DONE' }))).status).toBe(401);
    seedJob(job());
    const expired = await tokenFor({ now: Math.floor(Date.now() / 1000) - 7200 });
    expect((await call(workerPut(expired, { status: 'TEST_DONE' }))).status).toBe(401);
    const untrusted = await tokenFor({ key: 'other' });
    expect((await call(workerPut(untrusted, { status: 'TEST_DONE' }))).status).toBe(401);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('a type no extension registers a profile for is a bare 401', async () => {
    testExtension.jobs.length = 0;
    seedJob(job());
    expect((await call(workerPut(await tokenFor(), { status: 'TEST_DONE' }))).status).toBe(401);
  });

  it('the legacy handshake path is unchanged: no states limit it', async () => {
    seedJob(job());
    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, TYPE), { status: 'TEST_OTHER', userId: OWNER }),
    );
    expect(res.status).toBe(200);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: OWNER } });
  });

  it('no line carries the token', async () => {
    seedJob(job());
    const token = await tokenFor();
    await call(workerPut(token, { status: 'TEST_OTHER' }));
    await call(workerPut(token, { status: 'TEST_DONE' }, 'sub-2'));
    await call(workerPut(token, { status: 'TEST_DONE' }));
    for (const line of allLogs()) expect(line).not.toContain(token);
  });
});
