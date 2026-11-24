/* eslint-disable import/no-extraneous-dependencies */
/**
 * PUT /v1/sites/:siteName/submissions/:submissionId/status: route wiring for the handshake route
 * guard and, with real signed handshakes, who the change is attributed to.
 *
 * The first block mocks the wrapper with a plain context object, so it only proves the route's
 * wiring: that it binds the handshake to the loaded job (`assertHandshakeBoundToJob`, the real
 * helper from the built package) before acting. How a real signed token becomes that context,
 * and that `withAPISubmissionContext({ allowHandshake: true })` opts in, is proven in
 * packages/scms-server/tests/auth/withContextHandshake.test.ts.
 *
 * The second block runs the real `withAPISubmissionContext` and the real
 * `$updateSubmissionVersion` from the built package on a real job handshake signed with the test
 * secret (`@curvenote/scms-server/testing`). Only the app config,
 * the database (a small in-memory fake), the storage sync, the DTO and the Slack send are
 * replaced. The acting user is the job row's `invoked_by_id`, never a `userId` in the body.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus } from '@curvenote/scms-db';
import {
  legacy,
  routeCtx,
  serializeArgs,
  testConfig,
  users,
  TEST_IDS,
} from '@curvenote/scms-server/testing';

type Row = Record<string, any>;

const withAPISubmissionContext = vi.fn();
const jobFindUnique = vi.fn();
const updateSubmissionVersion = vi.fn();
const syncSubmissionAssets = vi.fn();
const formatSubmissionDTO = vi.fn();

/** The real exports of the built package, and the in-memory database the real code reads. */
const real = vi.hoisted(() => ({
  pkg: undefined as Record<string, any> | undefined,
  config: {} as Record<string, any>,
  users: new Map<string, Record<string, any>>(),
  activities: [] as Record<string, any>[],
  versionUpdates: [] as Record<string, any>[],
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
    site: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) =>
        where.name === SITE.name
          ? { ...SITE, submissionKinds: [], collections: [], domains: [], tags: [] }
          : null,
    },
    submission: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) =>
        where.id === 'sub-1'
          ? { id: 'sub-1', site_id: SITE.id, work_id: 'work-1', versions: [], activity: [] }
          : null,
    },
    work: {
      ...emptyModel,
      findUnique: async ({ where }: { where: Row }) =>
        where.id === 'work-1' ? { id: 'work-1', versions: [] } : null,
    },
    submissionVersion: {
      ...emptyModel,
      update: async ({ where, data }: { where: Row; data: Row }) => {
        real.versionUpdates.push({ where, data });
        return { id: where.id, submission_id: 'sub-1', submission: { id: 'sub-1' } };
      },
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
    withAPISubmissionContext,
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

/**
 * A workflow shaped like the PMC deposit workflow (extensions/demo-ext/packages/pmc/
 * src/workflows.ts, read-only submodule): its exact state names, none `visible` or `published`,
 * and the one job transition, `send_to_pmc` (PENDING → DEPOSITED, jobType PMC_DEPOSIT_FTP). The
 * PMC FTP worker (pmc-ftp-service/src/service.ts) sends `successState` = that transition's target
 * (DEPOSITED, pmc-deposit.ts) on success and `failureState` = DEPOSIT_FAILED on failure.
 */
const PMC_STATES = [
  'DRAFT',
  'PENDING',
  'NO_ACTION_NEEDED',
  'DEPOSITED',
  'DEPOSIT_FAILED',
  'DEPOSIT_CONFIRMED_BY_PMC',
  'DEPOSIT_REJECTED_BY_PMC',
  'SUBMITTERS_FILES_REQUESTED',
  'REVIEWER_APPROVED_INITIAL',
  'REVIEWER_REJECTED_INITIAL',
  'NIHMS_CONVERSION_COMPLETE',
  'REVIEWER_APPROVED_FINAL',
  'AVAILABLE_ON_PMC',
  'WITHDRAWN_FROM_PMC',
  'FAILED',
  'CANCELLED',
  'REMOVED_FROM_PROCESSING',
  'REQUEST_NEW_VERSION',
];

const testWorkflows = vi.hoisted(() => ({ list: [] as Record<string, any>[] }));

function workflowState(name: string, flags: { visible?: boolean; published?: boolean } = {}) {
  return {
    name,
    label: name,
    tags: [],
    authorOnly: false,
    inbox: false,
    visible: flags.visible ?? false,
    published: flags.published ?? false,
  };
}

testWorkflows.list.push(
  {
    version: 1,
    name: 'PMC_DEPOSIT_TEST',
    label: 'PMC deposit (test copy)',
    initialState: 'DRAFT',
    states: Object.fromEntries(PMC_STATES.map((n) => [n, workflowState(n)])),
    transitions: [
      {
        version: 1,
        name: 'send_to_pmc',
        sourceStateName: 'PENDING',
        targetStateName: 'DEPOSITED',
        labels: {},
        userTriggered: true,
        help: '',
        requiredScopes: [],
        requiresJob: true,
        options: { jobType: 'PMC_DEPOSIT_FTP', agency: 'demo' },
      },
    ],
  },
  {
    version: 1,
    name: 'ESCAPE_TEST',
    label: 'Escape test',
    initialState: 'DRAFT',
    states: { DRAFT: workflowState('DRAFT'), 'R&D <!channel>': workflowState('R&D <!channel>') },
    transitions: [],
  },
);

vi.mock('../../extensions/server', () => ({
  extensions: [{ id: 'test-workflows', getWorkflows: () => ({ workflows: testWorkflows.list }) }],
}));

const { action } = await import('./v1.sites.$siteName.submissions.$submissionId.status');

const JOB_ID = 'job-pmc';

function args() {
  return {
    params: { siteName: 'test-site', submissionId: 'sub-1' },
    request: new Request('http://localhost/v1/sites/test-site/submissions/sub-1/status', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'DEPOSITED', userId: 'user-1' }),
    }),
  } as never;
}

/** A context as the real withAPISubmissionContext leaves it after verifying a job handshake. */
function handshakeCtx(request: Request, audience: string) {
  return {
    ...routeCtx({
      request,
      user: users.serviceAccount(),
      handshake: { jobId: JOB_ID, jobType: audience },
      // Read when the route resolves the submission's workflow
      config: { app: { extensions: {} } },
      site: { id: 'site-1', name: 'test-site' },
    }),
    submission: { id: 'sub-1' },
    sendSlackNotification: vi.fn(async () => undefined),
  };
}

function jobRow(job_type: string) {
  return {
    id: JOB_ID,
    job_type,
    status: JobStatus.RUNNING,
    invoked_by_id: 'user-1',
    SubmissionVersion: {
      id: 'sv-1',
      submission: {
        id: 'sub-1',
        submitted_by: { id: 'user-1' },
        collection: { workflow: 'PMC_DEPOSIT_TEST' },
        site: { default_workflow: 'SIMPLE' },
      },
    },
  };
}

describe('PUT /v1/sites/:siteName/submissions/:submissionId/status handshake route guard wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    jobFindUnique.mockResolvedValue(jobRow('PMC_DEPOSIT_FTP'));
    updateSubmissionVersion.mockResolvedValue(undefined);
    syncSubmissionAssets.mockResolvedValue(undefined);
    formatSubmissionDTO.mockResolvedValue({ id: 'sub-1' });
  });

  it('opts in through withAPISubmissionContext({ allowHandshake: true })', async () => {
    const a = args() as any;
    withAPISubmissionContext.mockResolvedValue(handshakeCtx(a.request, 'PMC_DEPOSIT_FTP'));
    await action(a);
    expect(withAPISubmissionContext).toHaveBeenCalledWith(
      a,
      expect.any(Array),
      expect.objectContaining({ allowHandshake: true }),
    );
  });

  it('refuses a handshake whose audience is not the job type under enforce (401)', async () => {
    const a = args() as any;
    withAPISubmissionContext.mockResolvedValue(handshakeCtx(a.request, 'CHECK'));
    await expect(action(a)).rejects.toMatchObject({ status: 401 });
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
  });

  it('accepts a RUNNING PMC_DEPOSIT_FTP job with matching audience (200): the PMC FTP worker still works', async () => {
    const a = args() as any;
    withAPISubmissionContext.mockResolvedValue(handshakeCtx(a.request, 'PMC_DEPOSIT_FTP'));
    const response = await action(a);
    expect(response.status).toBe(200);
    expect(updateSubmissionVersion).toHaveBeenCalledOnce();
  });
});

/**
 * The status callback takes the acting user from the job row.
 * Real job handshakes, the real wrapper and the real `$updateSubmissionVersion` (which writes the
 * Activity row) from the built package.
 */
describe('PUT /v1/sites/:siteName/submissions/:submissionId/status attributes the change to the job', () => {
  const OWNER = 'owner-1';
  const ATTACKER = 'attacker-1';
  const STATUS_PATH = '/v1/sites/test-site/submissions/sub-1/status';
  let slack: ReturnType<typeof vi.fn>;
  let warn: ReturnType<typeof vi.spyOn>;
  let log: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;

  function job(opts: {
    invoked_by_id?: string | null;
    status?: JobStatus;
    submissionId?: string;
    job_type?: string;
    workflow?: string | null;
    linked?: boolean;
  }) {
    return {
      id: JOB_ID,
      job_type: opts.job_type ?? 'PMC_DEPOSIT_FTP',
      status: opts.status ?? JobStatus.RUNNING,
      invoked_by_id: opts.invoked_by_id === undefined ? OWNER : opts.invoked_by_id,
      SubmissionVersion:
        opts.linked === false
          ? null
          : {
              id: 'sv-1',
              submission: {
                id: opts.submissionId ?? 'sub-1',
                submitted_by: { id: OWNER },
                collection:
                  opts.workflow === null ? null : { workflow: opts.workflow ?? 'PMC_DEPOSIT_TEST' },
                site: { default_workflow: 'SIMPLE' },
              },
            },
    };
  }

  /**
   * The request a worker sends: what `createSubmissionsHandler(statusUrl, handshake).putStatus`
   * builds (packages/scms-tasks/src/submissions.ts, `scmsRequest` in utils.ts): PUT,
   * JSON, `Authorization: Bearer <handshake>`, body `{ status, userId }`.
   */
  function workerPut(token: string, body: Record<string, unknown>) {
    return {
      params: { siteName: 'test-site', submissionId: 'sub-1' },
      request: new Request(`${TEST_IDS.origin}${STATUS_PATH}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      }),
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

  function allLogs() {
    return [...log.mock.calls, ...warn.mock.calls, ...error.mock.calls].map((c) =>
      serializeArgs(c as unknown[]),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(real.config)) delete real.config[key];
    Object.assign(real.config, testConfig());
    real.users.clear();
    real.users.set(TEST_IDS.serviceAccount, users.serviceAccount());
    real.activities.length = 0;
    real.versionUpdates.length = 0;
    slack = vi.fn(async () => undefined);
    withAPISubmissionContext.mockImplementation(async (...a: unknown[]) => {
      const ctx = await real.pkg!.withAPISubmissionContext(...a);
      // The outbound Slack send is the only side effect replaced on the real context.
      ctx.sendSlackNotification = slack;
      return ctx;
    });
    updateSubmissionVersion.mockImplementation((...a: unknown[]) =>
      real.pkg!.$updateSubmissionVersion(...a),
    );
    syncSubmissionAssets.mockResolvedValue(undefined);
    formatSubmissionDTO.mockResolvedValue({ id: 'sub-1' });
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("status callback attributes the change to the job's invoked_by user, not the body", async () => {
    jobFindUnique.mockResolvedValue(job({ invoked_by_id: OWNER }));
    const token = legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP');

    const res = await call(workerPut(token, { status: 'DEPOSITED', userId: ATTACKER }));

    expect(res.status).toBe(200);
    expect(updateSubmissionVersion).toHaveBeenCalledWith(
      OWNER,
      'sv-1',
      expect.objectContaining({ status: 'DEPOSITED', jobId: JOB_ID }),
    );
    expect(real.activities).toHaveLength(1);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: OWNER } });
    expect(slack).toHaveBeenCalledOnce();
    expect(slack.mock.calls[0][0].user).toEqual({ id: OWNER });
    expect(JSON.stringify(real.activities)).not.toContain(ATTACKER);
    expect(JSON.stringify(slack.mock.calls)).not.toContain(ATTACKER);
    // The ignored userId is logged with ids only, never the token
    expect(warn).toHaveBeenCalledWith('[status] ignoring userId from body', {
      jobId: JOB_ID,
      actingIsServiceAccount: false,
    });
    for (const line of allLogs()) expect(line).not.toContain(token);
  });

  it('the PMC FTP worker still works: { status, userId } as scms-tasks putStatus sends it, on a RUNNING job of this submission, is a 200 attributed to the job invoker', async () => {
    // The PMC deposit worker sets the userId attribute to payload.user_id, the job's invoked_by_id
    jobFindUnique.mockResolvedValue(job({ invoked_by_id: OWNER }));

    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'DEPOSITED', userId: OWNER }),
    );

    expect(res.status).toBe(200);
    expect(real.activities).toHaveLength(1);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: OWNER } });
    expect(real.activities[0].status).toBe('DEPOSITED');
    expect(slack.mock.calls[0][0].user).toEqual({ id: OWNER });
    expect(warn).not.toHaveBeenCalledWith('[status] ignoring userId from body', expect.anything());
  });

  it("a body without userId is a 200, attributed to the job's invoker", async () => {
    jobFindUnique.mockResolvedValue(job({ invoked_by_id: OWNER }));

    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'DEPOSITED' }),
    );

    expect(res.status).toBe(200);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: OWNER } });
    expect(slack.mock.calls[0][0].user).toEqual({ id: OWNER });
  });

  it('a job with no invoker (invoked_by_id null) is attributed to the submissions service account, whatever the body says', async () => {
    jobFindUnique.mockResolvedValue(job({ invoked_by_id: null }));

    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), {
        status: 'DEPOSITED',
        userId: 'system',
      }),
    );

    expect(res.status).toBe(200);
    expect(real.activities[0].activity_by).toEqual({ connect: { id: TEST_IDS.serviceAccount } });
    expect(slack.mock.calls[0][0].user).toEqual({ id: TEST_IDS.serviceAccount });
  });

  it('a job that is not RUNNING is a 401 and changes nothing', async () => {
    jobFindUnique.mockResolvedValue(job({ status: JobStatus.COMPLETED }));

    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'PUBLISHED', userId: OWNER }),
    );

    expect(res.status).toBe(401);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
    expect(real.activities).toEqual([]);
  });

  it('a job of another submission is a 401 and changes nothing', async () => {
    jobFindUnique.mockResolvedValue(job({ submissionId: 'sub-other' }));

    const res = await call(
      workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'PUBLISHED', userId: OWNER }),
    );

    expect(res.status).toBe(401);
    expect(updateSubmissionVersion).not.toHaveBeenCalled();
    expect(real.activities).toEqual([]);
  });

  /**
   * What one RUNNING job's token can set.
   */
  describe('the status must be a non-public state of the workflow, set by a job type that calls this route', () => {
    it('THE PMC DEPOSIT FLOW KEEPS WORKING: DEPOSITED (success) and DEPOSIT_FAILED (failure), as the PMC FTP worker sends them, are 200 on a PMC-shaped workflow', async () => {
      for (const status of ['DEPOSITED', 'DEPOSIT_FAILED']) {
        real.activities.length = 0;
        jobFindUnique.mockResolvedValue(job({ invoked_by_id: OWNER }));
        const res = await call(
          workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status, userId: OWNER }),
        );
        expect(res.status, status).toBe(200);
        expect(real.activities).toHaveLength(1);
        expect(real.activities[0].status).toBe(status);
      }
    });

    it('an unknown status is 400 and changes nothing', async () => {
      for (const status of ['NOT_A_STATE', 'PUBLISHED', '<!channel>', '', 'deposited']) {
        jobFindUnique.mockResolvedValue(job({}));
        const res = await call(workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status }));
        expect(res.status, status).toBe(400);
      }
      expect(updateSubmissionVersion).not.toHaveBeenCalled();
      expect(real.activities).toEqual([]);
      expect(slack).not.toHaveBeenCalled();
      expect(syncSubmissionAssets).not.toHaveBeenCalled();
    });

    it('a published state, and any state the publish and unpublish jobs own, is refused (403)', async () => {
      const cases: [string, string][] = [
        ['SIMPLE', 'PUBLISHED'], // published: true
        ['SIMPLE', 'UNPUBLISHED'], // target of `unpublish` (jobType UNPUBLISH)
        ['SIMPLE', 'RETRACTED'], // target of `retract` (jobType UNPUBLISH)
        ['PRIVATE', 'PUBLISHED'],
        ['OPEN_REVIEW', 'PUBLISHED'],
        ['CLOSED_REVIEW', 'PUBLISHED'],
      ];
      for (const [workflow, status] of cases) {
        jobFindUnique.mockResolvedValue(job({ workflow }));
        const res = await call(workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status }));
        expect(res.status, `${workflow} ${status}`).toBe(403);
      }
      // A collection with no workflow falls back to the site's default (SIMPLE)
      jobFindUnique.mockResolvedValue(job({ workflow: null }));
      expect(
        (await call(workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'PUBLISHED' })))
          .status,
      ).toBe(403);
      expect(updateSubmissionVersion).not.toHaveBeenCalled();
      expect(real.activities).toEqual([]);
      expect(syncSubmissionAssets).not.toHaveBeenCalled();
    });

    it('a non-public state of a core workflow is still accepted', async () => {
      jobFindUnique.mockResolvedValue(job({ workflow: 'SIMPLE' }));
      const res = await call(
        workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'PENDING' }),
      );
      expect(res.status).toBe(200);
      expect(real.activities[0].status).toBe('PENDING');
    });

    it('a CONVERTER_TASK / CLI_CHECK / PUBLISH / UNPUBLISH / CHECK token is refused (403)', async () => {
      for (const jobType of ['CONVERTER_TASK', 'CLI_CHECK', 'PUBLISH', 'UNPUBLISH', 'CHECK']) {
        jobFindUnique.mockResolvedValue(job({ job_type: jobType }));
        const res = await call(
          workerPut(legacy.jobToken(JOB_ID, jobType), { status: 'DEPOSITED' }),
        );
        expect(res.status, jobType).toBe(403);
      }
      expect(updateSubmissionVersion).not.toHaveBeenCalled();
      expect(real.activities).toEqual([]);
    });

    it('a token of an extension ingest job is refused: its job is not linked to a submission version (401)', async () => {
      // The job that ingests a manuscript never links the job to a version
      jobFindUnique.mockResolvedValue(job({ job_type: 'FOUNDRY_INGEST', linked: false }));
      const res = await call(
        workerPut(legacy.jobToken(JOB_ID, 'FOUNDRY_INGEST'), { status: 'DEPOSITED' }),
      );
      expect(res.status).toBe(401);
      expect(updateSubmissionVersion).not.toHaveBeenCalled();
    });

    it('Slack text is escaped', async () => {
      jobFindUnique.mockResolvedValue(job({ workflow: 'ESCAPE_TEST' }));
      const res = await call(
        workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), { status: 'R&D <!channel>' }),
      );
      expect(res.status).toBe(200);
      const sent = slack.mock.calls[0][0];
      expect(sent.message).toBe('Submission status changed to R&amp;D &lt;!channel&gt;');
      expect(sent.metadata.status).toBe('R&amp;D &lt;!channel&gt;');
      expect(JSON.stringify(sent)).not.toContain('<!channel>');
      // The stored status is the state name itself
      expect(real.activities[0].status).toBe('R&D <!channel>');
    });

    it('the ignoring-userId log says whether the acting user is the service account', async () => {
      jobFindUnique.mockResolvedValue(job({ invoked_by_id: null }));
      await call(
        workerPut(legacy.jobToken(JOB_ID, 'PMC_DEPOSIT_FTP'), {
          status: 'DEPOSITED',
          userId: 'u-x',
        }),
      );
      expect(warn).toHaveBeenCalledWith('[status] ignoring userId from body', {
        jobId: JOB_ID,
        actingIsServiceAccount: true,
      });
    });
  });
});
