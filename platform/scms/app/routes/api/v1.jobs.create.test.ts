/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /v1/jobs (jobs API create), run end to end inside
 * the process: the real route module, the real `withContext`, the real `enqueueAndDispatchJob` and
 * `ensureJobRow` from the built `@curvenote/scms-server`, and real signed credentials (a user
 * session token as the CLI sends it, a signed session cookie as the browser sends it, a job
 * handshake and a cron token). Only two things are replaced, at the package boundary:
 *
 * - the app config (`@app-config/config`), so tokens are signed and verified with test secrets;
 * - the database (`getLowLevelPrismaClient` in `@curvenote/scms-db`), a small in-memory fake. A
 *   dispatch shows up as the pgmq send (`$queryRaw`), so "nothing dispatched" is observed where it
 *   would really happen.
 *
 * Over HTTP only `CLI_CHECK` may be created, by a signed-in active user (token or cookie), owned
 * by the caller. Every other type is created in-process
 * (transitions, work routes, ee/sites DOI scheduling, extensions, cron), never through this route;
 * their keeping working is pinned in
 * packages/scms-server/tests/jobs/enqueueAndDispatchJob.test.ts and
 * ee/sites/src/backend/jobs/schedule.inProcess.server.spec.ts. A job id that already
 * exists is a 409 before anything is dispatched.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { JobStatus, SiteRole, SystemRole } from '@curvenote/scms-db';

type Row = Record<string, any>;

const TEST_ORIGIN = 'https://scms.test';
const HANDSHAKE_ISSUER = `${TEST_ORIGIN}/handshake`;
const HANDSHAKE_SECRET = 'test-handshake-signing-secret';
const JWT_SECRET = 'test-jwt-signing-secret';
const SERVICE_ACCOUNT_ID = 'sa-1';

const db = vi.hoisted(() => ({
  config: {} as Record<string, any>,
  users: new Map<string, Record<string, any>>(),
  jobs: new Map<string, Record<string, any>>(),
  linkedJobs: [] as Record<string, any>[],
  activities: [] as Record<string, any>[],
  dispatches: [] as unknown[],
  jobWrites: 0,
}));

vi.mock('@app-config/config', () => ({
  loadValidatedConfig: vi.fn(async () => ({ fullConfig: db.config, environment: 'test' })),
}));

vi.mock('@curvenote/scms-db', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  const clone = <T>(v: T): T => (v == null ? v : structuredClone(v));

  /** Any model the fake does not know answers like an empty table. */
  const emptyModel = {
    findUnique: async () => null,
    findFirst: async () => null,
    findMany: async () => [],
    count: async () => 0,
  };

  const known: Record<string, any> = {
    user: {
      findUnique: async ({ where }: { where: Row }) => clone(db.users.get(where.id) ?? null),
    },
    systemRoleScope: { findUnique: async () => null },
    job: {
      findUnique: async ({ where }: { where: Row }) => clone(db.jobs.get(where.id) ?? null),
      findFirst: async ({ where }: { where: Row }) => clone(db.jobs.get(where?.id) ?? null),
      create: async ({ data }: { data: Row }) => {
        db.jobWrites += 1;
        if (db.jobs.has(data.id)) {
          throw new actual.Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
            code: 'P2002',
            clientVersion: 'test',
            meta: { target: ['id'] },
          });
        }
        db.jobs.set(data.id, clone(data));
        return clone(data);
      },
      update: async ({ where, data }: { where: Row; data: Row }) => {
        db.jobWrites += 1;
        const row = db.jobs.get(where.id);
        if (!row) throw new Error(`no job ${where.id}`);
        Object.assign(row, data);
        return clone(row);
      },
      updateMany: async () => {
        db.jobWrites += 1;
        return { count: 0 };
      },
    },
    linkedJob: {
      create: async ({ data }: { data: Row }) => {
        db.linkedJobs.push(data);
        return { id: data.id };
      },
    },
    activity: {
      ...emptyModel,
      create: async ({ data }: { data: Row }) => {
        db.activities.push(data);
        return { id: data.id };
      },
    },
    // The publishing-scope check at enqueue reads the site of the submission version
    submissionVersion: {
      ...emptyModel,
      findFirst: async ({ where }: { where: Row }) =>
        where?.id === 'sv-1' ? { id: 'sv-1', submission: { site: { name: 'test-site' } } } : null,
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
        if (prop === '$executeRaw') return async () => 0;
        // pgmq.send: the job is dispatched
        if (prop === '$queryRaw') {
          return async (...args: unknown[]) => {
            db.dispatches.push(args);
            return [{ send: BigInt(db.dispatches.length) }];
          };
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

const EXTENSION_JOB_TYPES = vi.hoisted(() => [
  'TEST_EXTENSION_INGEST',
  'TEST_EXTENSION_IMPORT',
  'TEST_EXTENSION_DEPOSIT',
  'TEST_EXTENSION_POLL',
  'TEST_EXTENSION_ADD',
  'TEST_EXTENSION_FAIL',
  'TEST_EXTENSION_JOB',
]);

vi.mock('../../extensions/server', () => ({
  extensions: [
    {
      id: 'test-ext',
      getJobs: () =>
        EXTENSION_JOB_TYPES.map((jobType) => ({ jobType, handler: async () => undefined })),
    },
  ],
}));

const {
  CLI_TRACKED_JOB_TYPES,
  createHandshakeToken,
  createScopedHandshakeToken,
  createSessionToken,
  sessionStorageFactory,
  setAuthzEnforceForTests,
} = await import('@curvenote/scms-server');
const { machine } = await import('@curvenote/scms-server/testing');
const { action } = await import('./v1.jobs');

type Mode = 'off' | 'log' | 'enforce';

function setConfig(mode: Mode = 'log') {
  // getConfig caches the first config it loads, so the same object is changed in place
  for (const key of Object.keys(db.config)) delete db.config[key];
  Object.assign(db.config, {
    api: {
      handshakeIssuer: HANDSHAKE_ISSUER,
      handshakeSigningSecret: HANDSHAKE_SECRET,
      handshakeRouteGuard: mode,
      submissionsServiceAccount: { id: SERVICE_ACCOUNT_ID },
      sessionTokenIssuer: `${TEST_ORIGIN}/v1/tokens/session`,
      sessionTokenAudience: `${TEST_ORIGIN}/v1`,
      tokenConfigUrl: `${TEST_ORIGIN}/v1/tokens/config`,
      jwtSigningSecret: JWT_SECRET,
      authCookieSecret: 'test-auth-cookie-secret',
      previewIssuer: TEST_ORIGIN,
      previewSigningSecret: 'test-preview-secret',
      privateCDNSigningInfo: {},
      databaseUrl: 'postgres://fake',
    },
    app: {},
    auth: {},
  });
}

const SITE = { id: 'site-1', name: 'test-site', title: 'Test Site' };

function addUser(
  id: string,
  opts: {
    system_role?: SystemRole;
    disabled?: boolean;
    pending?: boolean;
    siteAdmin?: boolean;
  } = {},
) {
  const row = {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    session_version: 0,
    disabled: opts.disabled ?? false,
    pending: opts.pending ?? false,
    ready_for_approval: false,
    site_roles: opts.siteAdmin
      ? [{ id: `sr-${id}`, user_id: id, site_id: SITE.id, role: SiteRole.ADMIN, site: SITE }]
      : [],
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
  db.users.set(id, row);
  return row;
}

/** The token `POST /v1/login` mints for the CLI, signed with the test `jwtSigningSecret`. */
function userToken(id: string) {
  return createSessionToken(
    { id, display_name: id, email: `${id}@scms.test` } as any,
    `${TEST_ORIGIN}/v1`,
    `${TEST_ORIGIN}/v1/tokens/session`,
    'test token',
    `${TEST_ORIGIN}/v1/tokens/config`,
    JWT_SECRET,
  );
}

/** A browser session cookie for `userId`, signed by the app's own session storage. */
async function sessionCookie(userId: string) {
  const storage = await sessionStorageFactory();
  const session = await storage.getSession();
  session.set('user', { userId } as any);
  const setCookie = await storage.commitSession(session);
  return setCookie.split(';')[0];
}

function jobToken(jobId: string, jobType: string) {
  return createHandshakeToken(jobId, jobType, HANDSHAKE_ISSUER, HANDSHAKE_SECRET);
}

type Credential = { authorization?: string; cookie?: string };

function post(body: unknown, cred: Credential = {}, contentType = 'application/json') {
  const headers: Record<string, string> = { 'Content-Type': contentType };
  if (cred.authorization) headers.Authorization = cred.authorization;
  if (cred.cookie) headers.Cookie = cred.cookie;
  return {
    request: new Request(`${TEST_ORIGIN}/v1/jobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
    params: {},
    context: {},
  } as any;
}

/** The status and body text of what the action returned or threw. */
async function call(args: unknown): Promise<{ status: number; text: string }> {
  let response: Response;
  try {
    response = (await action(args as any)) as Response;
  } catch (err) {
    if (!(err instanceof Response)) throw err;
    response = err;
  }
  return { status: response.status, text: await response.text().catch(() => '') };
}

const USER = 'user-1';
const OWNER = 'owner-1';
const EXISTING_ID = '018b9034-d660-7a20-9135-5794c1eb0bfc';

function seedJob(id: string, job_type: string, status: JobStatus, invoked_by_id = OWNER) {
  const row = {
    id,
    job_type,
    status,
    invoked_by_id,
    payload: { submission_version_id: 'sv-owner' },
    results: { owner: 'results' },
    messages: ['owner message'],
    activity_type: null,
    date_created: '2026-11-13T00:00:00.000Z',
    date_modified: '2026-11-13T00:00:00.000Z',
  };
  db.jobs.set(id, structuredClone(row));
  return row;
}

function expectNothingCreatedOrDispatched() {
  expect([...db.jobs.keys()]).toEqual([...seeded]);
  expect(db.jobWrites).toBe(0);
  expect(db.dispatches).toEqual([]);
  expect(db.linkedJobs).toEqual([]);
}

let seeded: string[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  setConfig('log');
  db.users.clear();
  db.jobs.clear();
  db.linkedJobs.length = 0;
  db.activities.length = 0;
  db.dispatches.length = 0;
  db.jobWrites = 0;
  seeded = [];
  addUser(USER, { siteAdmin: true });
  addUser(OWNER);
  addUser('disabled-1', { disabled: true });
  addUser('pending-1', { pending: true });
  addUser(SERVICE_ACCOUNT_ID, { system_role: SystemRole.SYSTEM_SERVICE });
});

/** The body `postNewCliCheckJob` sends (curvenote-cli/src/submissions/utils.ts, submit.ts). */
const CLI_BODY = {
  job_type: 'CLI_CHECK',
  payload: {
    site: 'test-site',
    collection: { id: 'col-1', name: 'articles' },
    kind: { id: 'kind-1', name: 'Original' },
    source: { repo: 'https://github.com/a/b', branch: 'main', commit: 'abc' },
    key: 'my-work-key',
  },
  results: { checks: { venue: 'test-site', kind: { id: 'kind-1', name: 'Original' } } },
};

describe('POST /v1/jobs: legitimate callers still work', () => {
  it("CLI still works: the CLI's exact create request (CLI_CHECK with payload and results, no id) with its user token is 201, QUEUED, owned by the caller, and not dispatched", async () => {
    const { status, text } = await call(
      post(CLI_BODY, { authorization: `Bearer ${userToken(USER)}` }),
    );

    expect(status).toBe(201);
    const json = JSON.parse(text);
    expect(json).toMatchObject({ job_type: 'CLI_CHECK', status: JobStatus.QUEUED });
    expect(typeof json.id).toBe('string');
    expect(db.jobs.get(json.id)).toMatchObject({
      job_type: 'CLI_CHECK',
      status: JobStatus.QUEUED,
      invoked_by_id: USER,
      payload: CLI_BODY.payload,
      results: CLI_BODY.results,
    });
    // CLI-tracked: the CLI drives the job with PATCH, nothing goes on the queue
    expect(db.dispatches).toEqual([]);
  });

  it('a signed-in browser session may still create a CLI_CHECK job, owned by that user', async () => {
    const { status, text } = await call(post(CLI_BODY, { cookie: await sessionCookie(USER) }));

    expect(status).toBe(201);
    expect(db.jobs.get(JSON.parse(text).id)).toMatchObject({
      job_type: 'CLI_CHECK',
      invoked_by_id: USER,
    });
  });

  it('a caller-chosen id that does not exist yet is still accepted (201) and used', async () => {
    const id = '018b9034-d660-7a20-9135-000000000001';
    const { status, text } = await call(
      post({ ...CLI_BODY, id }, { authorization: `Bearer ${userToken(USER)}` }),
    );

    expect(status).toBe(201);
    expect(JSON.parse(text).id).toBe(id);
    expect(db.jobs.get(id)).toMatchObject({ job_type: 'CLI_CHECK', invoked_by_id: USER });
  });
});

describe('a signed-in user cannot create any job type but CLI_CHECK over HTTP', () => {
  const REFUSED_TYPES = ['CHECK', 'PUBLISH', 'UNPUBLISH', 'CONVERTER_TASK', ...EXTENSION_JOB_TYPES];
  // A payload that passes the enqueue checks (the user is admin of the version's site), so
  // what refuses the job is the route's allow-list
  const payload = { submission_version_id: 'sv-1', work_version_id: 'wv-1', site: 'test-site' };

  describe.each([
    ['user token', async () => ({ authorization: `Bearer ${userToken(USER)}` })],
    ['session cookie', async () => ({ cookie: await sessionCookie(USER) })],
  ])('with a %s', (_label, credential) => {
    it.each(REFUSED_TYPES)(
      'a user cannot create a %s job (403); nothing is inserted or dispatched',
      async (jobType) => {
        const { status } = await call(post({ job_type: jobType, payload }, await credential()));

        expect(status).toBe(403);
        expectNothingCreatedOrDispatched();
      },
    );

    it('an omitted job_type (defaults to CHECK) is 403; nothing is inserted', async () => {
      const { status } = await call(post({ payload }, await credential()));

      expect(status).toBe(403);
      expectNothingCreatedOrDispatched();
    });
  });

  it('a system admin is refused too: the allow-list does not depend on scopes', async () => {
    addUser('admin-1', { system_role: SystemRole.ADMIN });
    const { status } = await call(
      post(
        { job_type: 'CONVERTER_TASK', payload },
        { authorization: `Bearer ${userToken('admin-1')}` },
      ),
    );

    expect(status).toBe(403);
    expectNothingCreatedOrDispatched();
  });

  it.each(['NOT_A_JOB_TYPE', 'LOOPBACK', 'JOB_FAILED_DEFAULT'])(
    'an unknown job_type %s is still 400',
    async (jobType) => {
      const { status } = await call(
        post({ job_type: jobType, payload }, { authorization: `Bearer ${userToken(USER)}` }),
      );

      expect(status).toBe(400);
      expectNothingCreatedOrDispatched();
    },
  );
});

describe('a job id that already exists is 409, and nothing is dispatched', () => {
  it.each([
    ['PUBLISH', JobStatus.CANCELLED],
    ['UNPUBLISH', JobStatus.RUNNING],
    ['CONVERTER_TASK', JobStatus.QUEUED],
    ['CLI_CHECK', JobStatus.QUEUED],
  ])(
    'POST CLI_CHECK with the id of an existing %s job (%s) is 409; the row (status, type, owner, results) is untouched and the response does not echo the payload or results',
    async (existingType, existingStatus) => {
      const before = seedJob(EXISTING_ID, existingType, existingStatus);
      seeded = [EXISTING_ID];

      const { status, text } = await call(
        post(
          {
            id: EXISTING_ID,
            job_type: 'CLI_CHECK',
            payload: { marker: 'caller-payload-marker' },
            results: { marker: 'caller-results-marker' },
          },
          { authorization: `Bearer ${userToken(USER)}` },
        ),
      );

      expect(status).toBe(409);
      expect(db.jobs.get(EXISTING_ID)).toEqual(before);
      expectNothingCreatedOrDispatched();
      expect(text).not.toContain('caller-payload-marker');
      expect(text).not.toContain('caller-results-marker');
      expect(text).not.toContain('owner message');
    },
  );

  it('the job owner reusing its own CLI_CHECK id is 409 too', async () => {
    const before = seedJob(EXISTING_ID, 'CLI_CHECK', JobStatus.RUNNING, USER);
    seeded = [EXISTING_ID];

    const { status } = await call(
      post({ ...CLI_BODY, id: EXISTING_ID }, { authorization: `Bearer ${userToken(USER)}` }),
    );

    expect(status).toBe(409);
    expect(db.jobs.get(EXISTING_ID)).toEqual(before);
    expectNothingCreatedOrDispatched();
  });

  it.each([
    ['CONVERTER_TASK', 'PUBLISH', JobStatus.CANCELLED],
    ['CHECK', 'UNPUBLISH', JobStatus.CANCELLED],
    ['PUBLISH', 'CONVERTER_TASK', JobStatus.RUNNING],
  ])(
    'reusing an existing id with another type (%s over a %s job, %s) is refused, dispatches nothing, and leaves the job alone',
    async (callerType, existingType, existingStatus) => {
      const before = seedJob(EXISTING_ID, existingType, existingStatus);
      seeded = [EXISTING_ID];

      const { status } = await call(
        post(
          {
            id: EXISTING_ID,
            job_type: callerType,
            payload: { submission_version_id: 'sv-1' },
          },
          { authorization: `Bearer ${userToken(USER)}` },
        ),
      );

      // The allow-list answers before the id is looked at
      expect(status).toBe(403);
      expect(db.jobs.get(EXISTING_ID)).toEqual(before);
      expectNothingCreatedOrDispatched();
    },
  );
});

describe('who may not create a job at all', () => {
  describe.each<Mode>(['off', 'log', 'enforce'])('handshakeRouteGuard %s', (mode) => {
    const expected = mode === 'enforce' ? 401 : 403;

    it(`a job handshake cannot create jobs (${expected}), whatever type it asks for`, async () => {
      setConfig(mode);
      seedJob('job-worker', 'CONVERTER_TASK', JobStatus.RUNNING, USER);
      seeded = ['job-worker'];
      const token = jobToken('job-worker', 'CONVERTER_TASK');

      for (const body of [CLI_BODY, { job_type: 'CONVERTER_TASK', payload: {} }]) {
        const { status } = await call(post(body, { authorization: `Bearer ${token}` }));
        expect(status, `${body.job_type}`).toBe(expected);
      }
      expectNothingCreatedOrDispatched();
    });

    it('a cron token cannot create jobs (401)', async () => {
      setConfig(mode);
      const token = createScopedHandshakeToken('POST:/v1/jobs', HANDSHAKE_ISSUER, HANDSHAKE_SECRET);

      const { status } = await call(post(CLI_BODY, { authorization: `Bearer ${token}` }));

      expect(status).toBe(401);
      expectNothingCreatedOrDispatched();
    });
  });

  it('anonymous is 401', async () => {
    const { status } = await call(post(CLI_BODY));

    expect(status).toBe(401);
    expectNothingCreatedOrDispatched();
  });

  describe.each([
    ['disabled', 'disabled-1'],
    ['pending', 'pending-1'],
  ])('a %s user', (_label, userId) => {
    it('cannot create a CLI_CHECK job with a user token (401)', async () => {
      const { status } = await call(
        post(CLI_BODY, { authorization: `Bearer ${userToken(userId)}` }),
      );

      expect(status).toBe(401);
      expectNothingCreatedOrDispatched();
    });

    it('cannot create a CLI_CHECK job with a session cookie (401)', async () => {
      const { status } = await call(post(CLI_BODY, { cookie: await sessionCookie(userId) }));

      expect(status).toBe(401);
      expectNothingCreatedOrDispatched();
    });
  });
});

describe('body fields the caller must not set', () => {
  it.each([
    ['invoked_by_id', { invoked_by_id: OWNER }],
    [
      'dependents',
      {
        dependents: [{ job_id: 'dep-1', job_type: 'PUBLISH', payload: {}, trigger_on: 'success' }],
      },
    ],
    ['scheduled_at', { scheduled_at: '2099-01-01T00:00:00.000Z' }],
    ['status', { status: JobStatus.COMPLETED }],
    ['follow_on', { follow_on: { on_success: { job_type: 'PUBLISH', payload: {} } } }],
  ])('%s is refused (400); nothing is inserted', async (_field, extra) => {
    const { status } = await call(
      post({ ...CLI_BODY, ...extra }, { authorization: `Bearer ${userToken(USER)}` }),
    );

    expect(status).toBe(400);
    expectNothingCreatedOrDispatched();
  });

  it("a forged activity_type on another user's work: a CONVERTER_TASK naming the victim's work version is refused (403); no job, no Activity, nothing dispatched", async () => {
    const { status } = await call(
      post(
        {
          job_type: 'CONVERTER_TASK',
          payload: { work_version_id: 'wv-victim', target: 'pdf' },
          activity_type: 'CONVERTER_TASK_STARTED',
          activity_data: { converter: 'forged' },
        },
        { authorization: `Bearer ${userToken(USER)}` },
      ),
    );

    expect(status).toBe(403);
    expectNothingCreatedOrDispatched();
    expect(db.activities).toEqual([]);
  });

  it("an activity_type on a CLI_CHECK job naming another user's work version writes no Activity and dispatches nothing", async () => {
    const response = await call(
      post(
        {
          ...CLI_BODY,
          payload: { ...CLI_BODY.payload, work_version_id: 'wv-victim' },
          activity_type: 'CHECK_STARTED',
          activity_data: { forged: true },
        },
        { authorization: `Bearer ${userToken(USER)}` },
      ),
    );

    // Refused outright, before anything is written
    expect(response.status).toBe(400);
    expectNothingCreatedOrDispatched();
    expect(db.activities).toEqual([]);
  });
});

/**
 * The types POST /v1/jobs creates are derived from `CLI_TRACKED_JOB_TYPES` (the
 * jobs whose lifecycle the CLI drives with PATCH, which `canUpdateJob` and the job link check also
 * read). A type added to the route's allow-list that the CLI does not track would be a job a user
 * creates and nobody may update; this fails if one is ever added.
 */
describe('only CLI-tracked job types are created over HTTP', () => {
  const ALL_TYPES = [
    'CHECK',
    'CLI_CHECK',
    'PUBLISH',
    'UNPUBLISH',
    'CONVERTER_TASK',
    ...EXTENSION_JOB_TYPES,
  ];

  it('CLI_TRACKED_JOB_TYPES is CLI_CHECK (the route allows no more than it)', () => {
    expect([...CLI_TRACKED_JOB_TYPES]).toEqual(['CLI_CHECK']);
  });

  it.each(ALL_TYPES)(
    '0.3-1: %s is created (201) if and only if CLI_TRACKED_JOB_TYPES has it, otherwise 403',
    async (jobType) => {
      const { status } = await call(
        post({ job_type: jobType, payload: {} }, { authorization: `Bearer ${userToken(USER)}` }),
      );

      if (CLI_TRACKED_JOB_TYPES.has(jobType)) {
        expect(status).toBe(201);
      } else {
        expect(status).toBe(403);
        expectNothingCreatedOrDispatched();
      }
    },
  );
});

/**
 * The body is read as JSON only when the media type is `application/json`. A cross-site form or a
 * "simple" fetch, which the browser sends with the user's cookies and without a CORS preflight,
 * can only use `text/plain`, `multipart/form-data` or `application/x-www-form-urlencoded`; a
 * parameter naming `application/json` does not make one of these JSON.
 */
describe('the JSON content type is the media type, not a substring', () => {
  it.each([
    'text/plain; a=application/json',
    'multipart/form-data; boundary=application/json',
    'application/x-www-form-urlencoded;x=application/json',
  ])(
    '0.3-2: a signed-in browser session posting %j is refused (400); nothing is inserted',
    async (contentType) => {
      const { status } = await call(
        post(CLI_BODY, { cookie: await sessionCookie(USER) }, contentType),
      );

      expect(status).toBe(400);
      expectNothingCreatedOrDispatched();
    },
  );

  it.each(['application/json; charset=utf-8', 'Application/JSON'])(
    '%j is JSON: the CLI_CHECK job is created (201)',
    async (contentType) => {
      const { status } = await call(
        post(CLI_BODY, { authorization: `Bearer ${userToken(USER)}` }, contentType),
      );

      expect(status).toBe(201);
    },
  );
});

/**
 * End to end through the real reader: `api.jobsApiLimits.payload` caps the body of
 * POST /v1/jobs (group createJob). Off by default: nothing changes; log lets everything through;
 * enforce refuses an oversized or too deeply nested body before anything is written, and only
 * after the caller is known to be a signed-in, active user.
 */
describe('payload limits on POST /v1/jobs', () => {
  function withPayloadLimits(payload: Record<string, unknown> | undefined) {
    (db.config.api as Record<string, unknown>).jobsApiLimits =
      payload === undefined ? undefined : { payload };
  }
  const big = { ...CLI_BODY, payload: { ...CLI_BODY.payload, blob: 'x'.repeat(4096) } };
  let deep: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < 40; i++) deep = { a: deep };
  const deepBody = { ...CLI_BODY, payload: deep };

  it('with no limits set (off) an oversized, deeply nested body is created (201)', async () => {
    withPayloadLimits(undefined);
    expect((await call(post(big, { authorization: `Bearer ${userToken(USER)}` }))).status).toBe(
      201,
    );
    expect(
      (await call(post(deepBody, { authorization: `Bearer ${userToken(USER)}` }))).status,
    ).toBe(201);
  });

  it('log: the same bodies are created (201)', async () => {
    withPayloadLimits({ mode: 'log', maxBytes: { createJob: 1024 } });
    expect((await call(post(big, { authorization: `Bearer ${userToken(USER)}` }))).status).toBe(
      201,
    );
    expect(
      (await call(post(deepBody, { authorization: `Bearer ${userToken(USER)}` }))).status,
    ).toBe(201);
  });

  it('enforce: an oversized body is 413 in the error shape, and nothing is created or dispatched', async () => {
    withPayloadLimits({ mode: 'enforce', maxBytes: { createJob: 1024 } });
    const { status, text } = await call(post(big, { authorization: `Bearer ${userToken(USER)}` }));
    expect(status).toBe(413);
    expect(JSON.parse(text)).toEqual({ status: 413, message: 'payload too large' });
    expectNothingCreatedOrDispatched();
  });

  it('enforce: a body nested deeper than 32 is 400, and nothing is created', async () => {
    withPayloadLimits({ mode: 'enforce' });
    const { status, text } = await call(
      post(deepBody, { authorization: `Bearer ${userToken(USER)}` }),
    );
    expect(status).toBe(400);
    expect(JSON.parse(text)).toEqual({ status: 400, message: 'payload too deeply nested' });
    expectNothingCreatedOrDispatched();
  });

  it('enforce: an anonymous caller or a job handshake gets 401 / 403, never 413', async () => {
    withPayloadLimits({ mode: 'enforce', maxBytes: { createJob: 16 } });
    expect((await call(post(big))).status).toBe(401);
    expect(
      (await call(post(big, { authorization: `Bearer ${jobToken('job-x', 'CLI_CHECK')}` }))).status,
    ).toBe(403);
    expectNothingCreatedOrDispatched();
  });
});

/**
 * After the allow-list, the route asks for `job:create:<type>` (`jobCreateScope`), so
 * `job:create:cli-check` for the one type it creates. USER and SERVICE hold it (code default and
 * migration), a system admin passes through the bypass. A real user whose system role is ANON
 * holds no scope.
 */
describe('POST /v1/jobs asks for job:create:cli-check', () => {
  it('a SERVICE user creates a CLI_CHECK job (201)', async () => {
    addUser('service-1', { system_role: SystemRole.SERVICE });
    const { status } = await call(
      post(CLI_BODY, { authorization: `Bearer ${userToken('service-1')}` }),
    );
    expect(status).toBe(201);
  });

  it('a system admin creates a CLI_CHECK job (201)', async () => {
    addUser('admin-1', { system_role: SystemRole.ADMIN });
    const { status } = await call(
      post(CLI_BODY, { authorization: `Bearer ${userToken('admin-1')}` }),
    );
    expect(status).toBe(201);
  });

  it('a user whose system role is ANON is refused (403); nothing is inserted', async () => {
    addUser('anon-role-1', { system_role: SystemRole.ANON });
    const { status, text } = await call(
      post(CLI_BODY, { authorization: `Bearer ${userToken('anon-role-1')}` }),
    );
    expect(status).toBe(403);
    expect(text).not.toContain('cannot be created over the API');
    expectNothingCreatedOrDispatched();
  });

  it('an ANON-role user asking for another type gets the allow-list refusal first', async () => {
    addUser('anon-role-1', { system_role: SystemRole.ANON });
    const { status, text } = await call(
      post(
        { job_type: 'CONVERTER_TASK', payload: {} },
        { authorization: `Bearer ${userToken('anon-role-1')}` },
      ),
    );
    expect(status).toBe(403);
    expect(text).toContain('cannot be created over the API');
  });
});

/**
 * POST /v1/jobs checks the payload cap, the rate limit and `job:create:<type>`. A scoped job
 * token is not a credential here (the route does not opt in): it is 401 before any of them, in
 * every helper mode, and is never a user.
 */
describe('POST /v1/jobs refuses a scoped job token before every check', () => {
  afterEach(() => setAuthzEnforceForTests(null));

  it.each(['bypass', 'scopes'] as const)(
    '%s mode: 401 for a job token, whatever type it asks for, and nothing is created',
    async (mode) => {
      setAuthzEnforceForTests({ general: mode, site: mode, work: mode });
      (db.config.api as Record<string, unknown>).jobsApiLimits = {
        payload: { mode: 'enforce', maxBytes: { createJob: 16 } },
      };
      const token = await machine.jobToken({ id: 'job-x', type: 'CLI_CHECK', invokedBy: USER });
      for (const body of [CLI_BODY, { job_type: 'CONVERTER_TASK', payload: {} }]) {
        const { status } = await call(post(body, { authorization: `Bearer ${token}` }));
        expect(status, body.job_type).toBe(401);
      }
      expectNothingCreatedOrDispatched();
    },
  );
});
