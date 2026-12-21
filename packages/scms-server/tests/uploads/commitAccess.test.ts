/* eslint-disable import/no-extraneous-dependencies */
/**
 * `POST /v1/uploads/commit` copies staged files
 * into `<cdn bucket>/<cdnKey>/…` only when the caller may write that key.
 *
 * - A key no work version or router uses yet (the CLI stages, gets a fresh key, commits, and only
 *   then creates the work) is open to any signed-in user, on any of the CDN buckets.
 * - A key a work version uses needs `work:update` on every work that uses it, and the bucket of
 *   that version's `cdn`; a router's key needs the user who created the router.
 * - A job handshake writes only the key of a work version its job is linked to (`LinkedJob`, as the
 *   converter and the Proofig PDF worker are), in that version's bucket, while the job is QUEUED or
 *   RUNNING. It never writes a fresh key and never falls through to the user rules (under `off` and
 *   `log` its user is the service account, a system admin).
 *
 * Every context comes from the real `withAPISecureContext`, given a real signed credential from
 * `@curvenote/scms-server/testing`. Only the config, session store and database are mocked; the
 * database is a small in-memory fake. The route test in
 * platform/scms/app/routes/api/v1.uploads.commit.test.ts mocks this helper.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';
import { argsFor, caught, legacy, testConfig, userToken, users } from '../../src/testing/index.js';
import type { HandshakeRouteGuardMode } from '../../src/backend/handshake-guard.server.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Row>(),
  jobs: new Map<string, Row>(),
  linkedJobs: [] as Row[],
  workVersions: [] as Row[],
  workUsers: [] as Row[],
  routers: [] as Row[],
}));

/** Matches a prisma `where` of plain equalities; an empty or missing `where` matches nothing. */
function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  const keys = Object.keys(where);
  if (keys.length === 0) return false;
  return keys.every((key) => row[key] === where[key]);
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
    user: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.users.get(where.id) ?? null),
    },
    job: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => db.jobs.get(where.id) ?? null),
    },
    linkedJob: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.linkedJobs.filter((r) => matches(r, where)),
      ),
    },
    workVersion: {
      findMany: vi.fn(async ({ where }: { where: Row }) => {
        // `{ id: { in: [...] } }` or plain equalities
        if (where?.id?.in) return db.workVersions.filter((r) => where.id.in.includes(r.id));
        return db.workVersions.filter((r) => matches(r, where));
      }),
    },
    workUser: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.workUsers.filter((r) => matches(r, where)),
      ),
    },
    dnsRouter: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.routers.filter((r) => matches(r, where)),
      ),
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

import { withAPISecureContext } from '../../src/backend/context.server.js';
import {
  assertCanAttachCdnKey,
  assertCanCommitToCdnKey,
  commitDestination,
} from '../../src/backend/uploads/commitAccess.server.js';

const OPT_IN = { allowJobHandshake: true };
const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];

/** The CDN buckets the test deployment knows (`knownBucketInfoMap`), as `StorageBackend` maps them. */
const PRV = 'https://prv.scms.test';
const TMP = 'https://tmp.scms.test';
const PUB = 'https://pub.scms.test';
const CDN = 'https://cdn.scms.test';
const BUCKET_BY_CDN: Record<string, string> = {
  [PRV]: 'prv',
  [TMP]: 'tmp',
  [PUB]: 'pub',
  [CDN]: 'cdn',
};
const backend = {
  knownBucketFromCDN: (cdn: string) => BUCKET_BY_CDN[cdn.replace(/\/$/, '')] ?? null,
} as any;

const KEY = '0190c3a4-0000-7000-8000-00000000000a';
const OTHER_KEY = '0190c3a4-0000-7000-8000-00000000000b';
const FRESH_KEY = '0190c3a4-0000-7000-8000-00000000000f';
const ROUTER_KEY = '0190c3a4-0000-7000-8000-0000000000aa';

function userRow(id: string, opts: { system_role?: SystemRole } = {}) {
  return {
    id,
    email: `${id}@scms.test`,
    display_name: id,
    system_role: opts.system_role ?? SystemRole.USER,
    disabled: false,
    pending: false,
    ready_for_approval: false,
    site_roles: [],
    work_roles: [],
    linkedAccounts: [],
    roles: [],
  };
}

function addWorkVersion(id: string, work_id: string, cdn: string | null, cdn_key: string) {
  db.workVersions.push({ id, work_id, cdn, cdn_key });
}

function addWorkRole(user_id: string, work_id: string, role: WorkRole) {
  db.workUsers.push({ id: `wu-${user_id}-${work_id}`, user_id, work_id, role });
}

function addJob(id: string, job_type: string, opts: { status?: string; payload?: Row } = {}) {
  db.jobs.set(id, {
    id,
    job_type,
    status: opts.status ?? 'RUNNING',
    payload: opts.payload ?? {},
  });
}

function linkJob(job_id: string, work_version_id: string) {
  db.linkedJobs.push({ id: `lj-${job_id}-${work_version_id}`, job_id, work_version_id });
}

const bearer = (token: string) => `Bearer ${token}`;

/** The context `POST /v1/uploads/commit` gets for each kind of caller. */
const as = {
  user: (userId: string) =>
    withAPISecureContext(
      argsFor('POST', '/v1/uploads/commit', {
        authorization: bearer(userToken(db.users.get(userId) as any)),
      }),
      OPT_IN,
    ),
  handshake: (token: string) =>
    withAPISecureContext(
      argsFor('POST', '/v1/uploads/commit', { authorization: bearer(token) }),
      OPT_IN,
    ),
};

/** 'ok', or the status of the thrown Response. */
async function commit(ctx: any, cdn: string, cdnKey: string): Promise<'ok' | number> {
  const thrown = await caught(() => assertCanCommitToCdnKey(ctx, backend, cdn, cdnKey));
  if (thrown === undefined) return 'ok';
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.users.clear();
  db.jobs.clear();
  db.linkedJobs.length = 0;
  db.workVersions.length = 0;
  db.workUsers.length = 0;
  db.routers.length = 0;
  db.users.set('sa-1', users.serviceAccount());
  for (const id of ['owner', 'contributor', 'viewer', 'outsider']) db.users.set(id, userRow(id));
  db.users.set('admin', userRow('admin', { system_role: SystemRole.ADMIN }));

  // The owner's private work, on the private bucket
  addWorkVersion('wv-1', 'work-1', PRV, KEY);
  addWorkRole('owner', 'work-1', WorkRole.OWNER);
  addWorkRole('contributor', 'work-1', WorkRole.CONTRIBUTOR);
  addWorkRole('viewer', 'work-1', WorkRole.VIEWER);
  // Another user's work
  addWorkVersion('wv-2', 'work-2', PRV, OTHER_KEY);

  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('a user commits into a key only when they may write it', () => {
  test("a user cannot commit into a cdnKey that belongs to another user's work", async () => {
    expect(await commit(await as.user('outsider'), PRV, KEY)).toBe(403);
    expect(await commit(await as.user('owner'), PRV, OTHER_KEY)).toBe(403);
  });

  test('the owner and a contributor of the work still commit into its key', async () => {
    expect(await commit(await as.user('owner'), PRV, KEY)).toBe('ok');
    expect(await commit(await as.user('contributor'), PRV, KEY)).toBe('ok');
  });

  test('a viewer of the work cannot commit into its key', async () => {
    expect(await commit(await as.user('viewer'), PRV, KEY)).toBe(403);
  });

  test.each([
    ['disabled', { disabled: true }],
    ['pending', { pending: true }],
    ['waiting for approval', { ready_for_approval: true }],
  ])('a %s owner of the work cannot commit into its key (401)', async (_, flags) => {
    const ctx = await as.user('owner');
    Object.assign(ctx.user!, flags);
    expect(await commit(ctx, PRV, KEY)).toBe(401);
  });

  test('a system admin with no role on the work still commits (today’s access)', async () => {
    expect(await commit(await as.user('admin'), PRV, KEY)).toBe('ok');
  });

  test('CLI still works: a signed-in user commits to a fresh key referenced by nothing, on any CDN bucket', async () => {
    const ctx = await as.user('outsider');
    // `curvenote submit` (private or draft), `work push --public`, `deploy`
    for (const cdn of [PRV, TMP, PUB, CDN, `${PRV}/`]) {
      expect(await commit(ctx, cdn, FRESH_KEY), cdn).toBe('ok');
    }
  });

  test('a cdn that is not one of the deployment’s CDN buckets is refused', async () => {
    const ctx = await as.user('owner');
    expect(await commit(ctx, 'https://evil.test', FRESH_KEY)).toBe(400);
    expect(await commit(ctx, 'https://prv.scms.test.evil.test', FRESH_KEY)).toBe(400);
  });

  test('the owner cannot write their private work’s key into the public bucket', async () => {
    const ctx = await as.user('owner');
    expect(await commit(ctx, PUB, KEY)).toBe(403);
    expect(await commit(ctx, CDN, KEY)).toBe(403);
    expect(await commit(ctx, TMP, KEY)).toBe(403);
  });

  test('a key that another work also uses needs update on every work that uses it', async () => {
    // Another user's own work names this key too, so they own a work that uses it
    addWorkVersion('wv-claim', 'work-claim', PRV, OTHER_KEY);
    addWorkRole('outsider', 'work-claim', WorkRole.OWNER);
    expect(await commit(await as.user('outsider'), PRV, OTHER_KEY)).toBe(403);
  });

  test('a work version with no cdn is not a bucket anyone may write its key into', async () => {
    addWorkVersion('wv-nocdn', 'work-1', null, FRESH_KEY);
    expect(await commit(await as.user('owner'), PRV, FRESH_KEY)).toBe(403);
  });

  test("a router's key: refused for another user, allowed for the user who created the router", async () => {
    db.routers.push({ id: 'r-1', cdn: CDN, cdn_key: ROUTER_KEY, created_by_id: 'owner' });
    expect(await commit(await as.user('outsider'), CDN, ROUTER_KEY)).toBe(403);
    expect(await commit(await as.user('owner'), CDN, ROUTER_KEY)).toBe('ok');
    expect(await commit(await as.user('owner'), PRV, ROUTER_KEY)).toBe(403);
  });
});

describe('a job handshake commits only into the key of a work version its job is linked to', () => {
  for (const mode of MODES) {
    describe(`handshakeRouteGuard: ${mode}`, () => {
      beforeEach(() => {
        db.config = testConfig({ api: { handshakeRouteGuard: mode } });
      });

      test("converter still works: CONVERTER_TASK job commits into its linked version's key", async () => {
        addJob('job-conv', 'CONVERTER_TASK', { payload: { work_version_id: 'wv-1' } });
        linkJob('job-conv', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, KEY)).toBe('ok');
        expect(await commit(ctx, `${PRV}/`, KEY)).toBe('ok');
      });

      test('a QUEUED converter job commits too', async () => {
        addJob('job-conv', 'CONVERTER_TASK', { status: 'QUEUED' });
        linkJob('job-conv', 'wv-1');
        expect(
          await commit(await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK')), PRV, KEY),
        ).toBe('ok');
      });

      test("proofig still works: PROOFIG_PERSIST_PDF job commits into its linked version's key", async () => {
        addJob('job-pdf', 'PROOFIG_PERSIST_PDF', {
          payload: { work_version_id: 'wv-1', check_service_run_id: 'run-1' },
        });
        linkJob('job-pdf', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-pdf', 'PROOFIG_PERSIST_PDF'));
        expect(await commit(ctx, PRV, KEY)).toBe('ok');
      });

      test('a server-created job names its version in payload.work_version_id when it has no link', async () => {
        addJob('job-pdf', 'PROOFIG_PERSIST_PDF', { payload: { work_version_id: 'wv-1' } });
        const ctx = await as.handshake(legacy.jobToken('job-pdf', 'PROOFIG_PERSIST_PDF'));
        expect(await commit(ctx, PRV, KEY)).toBe('ok');
      });

      test("a job token cannot commit into another work version's key", async () => {
        addJob('job-conv', 'CONVERTER_TASK', { payload: { work_version_id: 'wv-1' } });
        linkJob('job-conv', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, OTHER_KEY)).toBe(403);
      });

      test('a job token cannot commit into a fresh key (it never falls through to the user rules)', async () => {
        addJob('job-conv', 'CONVERTER_TASK');
        linkJob('job-conv', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, FRESH_KEY)).toBe(403);
      });

      test('a job token cannot write its version’s key into another bucket', async () => {
        addJob('job-conv', 'CONVERTER_TASK');
        linkJob('job-conv', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PUB, KEY)).toBe(403);
        expect(await commit(ctx, 'https://evil.test', KEY)).toBe(400);
      });

      test('a finished job’s token commits nothing', async () => {
        for (const status of ['COMPLETED', 'FAILED', 'CANCELLED', 'BLOCKED']) {
          addJob('job-conv', 'CONVERTER_TASK', { status });
          db.linkedJobs.length = 0;
          linkJob('job-conv', 'wv-1');
          const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
          expect(await commit(ctx, PRV, KEY), status).toBe(403);
        }
      });

      test('a job with no work version (PMC deposit) commits nothing', async () => {
        addJob('job-pmc', 'PMC_DEPOSIT_FTP');
        const ctx = await as.handshake(legacy.jobToken('job-pmc', 'PMC_DEPOSIT_FTP'));
        expect(await commit(ctx, PRV, KEY)).toBe(403);
        expect(await commit(ctx, PRV, FRESH_KEY)).toBe(403);
      });

      test('a token whose job does not exist commits nothing', async () => {
        const ctx = await as.handshake(legacy.jobToken('job-gone', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, KEY)).toBe(403);
      });

      test('a job token cannot commit into a key that another work also uses', async () => {
        // Another work's version names this work's key, and a server-created converter job is
        // linked to that version
        addWorkVersion('wv-claim', 'work-claim', PRV, KEY);
        addJob('job-conv', 'CONVERTER_TASK', { payload: { work_version_id: 'wv-claim' } });
        linkJob('job-conv', 'wv-claim');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, KEY)).toBe(403);
      });

      test('a job token cannot commit into a key that a router uses', async () => {
        db.routers.push({ id: 'r-1', cdn: PRV, cdn_key: KEY, created_by_id: 'outsider' });
        addJob('job-conv', 'CONVERTER_TASK', { payload: { work_version_id: 'wv-1' } });
        linkJob('job-conv', 'wv-1');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, KEY)).toBe(403);
      });

      test('converter still works when several versions of its one work share the key', async () => {
        // `curvenote work register --cdn-key` can name the key of an earlier version of the work
        addWorkVersion('wv-1b', 'work-1', PRV, KEY);
        addJob('job-conv', 'CONVERTER_TASK', { payload: { work_version_id: 'wv-1b' } });
        linkJob('job-conv', 'wv-1b');
        const ctx = await as.handshake(legacy.jobToken('job-conv', 'CONVERTER_TASK'));
        expect(await commit(ctx, PRV, KEY)).toBe('ok');
      });

      test('payload.work_version_id of a job type users create over HTTP does not count', async () => {
        // A user writes a CLI_CHECK job's payload (POST /v1/jobs)
        addJob('job-cli', 'CLI_CHECK', { payload: { work_version_id: 'wv-2' } });
        const ctx = await as.handshake(legacy.jobToken('job-cli', 'CLI_CHECK'));
        expect(await commit(ctx, PRV, OTHER_KEY)).toBe(403);
      });
    });
  }

  test('a token whose aud is not its job’s type is refused under enforce', async () => {
    addJob('job-conv', 'CONVERTER_TASK');
    linkJob('job-conv', 'wv-1');
    const ctx = await as.handshake(legacy.jobToken('job-conv', 'PROOFIG_PERSIST_PDF'));
    expect(await commit(ctx, PRV, KEY)).toBe(401);
  });
});

describe('a committed file stays inside its key', () => {
  test('a path under the key, with or without the key and a leading slash, lands under the key', () => {
    expect(commitDestination(KEY, 'index.html')).toBe(`${KEY}/index.html`);
    expect(commitDestination(KEY, 'public/a b/fig-1.png')).toBe(`${KEY}/public/a b/fig-1.png`);
    expect(commitDestination(KEY, `${KEY}/config.json`)).toBe(`${KEY}/config.json`);
    expect(commitDestination(KEY, `/${KEY}/config.json`)).toBe(`${KEY}/config.json`);
    expect(commitDestination(KEY, 'generated/run-1/proofig-report.pdf')).toBe(
      `${KEY}/generated/run-1/proofig-report.pdf`,
    );
    expect(commitDestination(KEY, 'a%20b.png')).toBe(`${KEY}/a%20b.png`);
  });

  test('a name with a bare % (not an escape) is checked as written and accepted', () => {
    expect(commitDestination(KEY, '50%.png')).toBe(`${KEY}/50%.png`);
    expect(commitDestination(KEY, 'figures/100% done/a.png')).toBe(
      `${KEY}/figures/100% done/a.png`,
    );
    expect(commitDestination(KEY, '%zz')).toBe(`${KEY}/%zz`);
    expect(commitDestination(KEY, `${KEY}/50%.png`)).toBe(`${KEY}/50%.png`);
  });

  const escapes = [
    '../other/index.html',
    `${KEY}/../${OTHER_KEY}/index.html`,
    'a/../../x',
    './a',
    'a/./b',
    '..',
    '%2e%2e/x',
    'a/%2E%2e/b',
    '.%2e/x',
    'a%2fb/../../x',
    'a%2F..%2Fx',
    'a\\..\\x',
    'a%5c..%5cx',
    'a//b',
    '//other/x',
    '',
    '/',
    `${KEY}/`,
    'a/\u0000b',
    'a/\nb',
    'a/%00b',
    // A bare % elsewhere in the name does not hide an encoded separator
    'a%2f%zz/../../x',
    'a%2F..%2F50%',
    'a%5c..%5c50%',
    '%00%',
  ];
  for (const path of escapes) {
    test(`path ${JSON.stringify(path)} is refused (400)`, async () => {
      const thrown = await caught(() => commitDestination(KEY, path));
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(400);
    });
  }
});

/**
 * Creating a work, a version or a router attaches a `cdn_key` from the request. The key must be
 * a UUID (400) and the caller must be able to commit to it in that bucket (the rule above: a
 * fresh key, `work:update` on every work using it, the router's creator); `cdn` must name one of
 * the deployment's CDN buckets (400). A `cdn_key` gives a work signed access to the files under
 * it, so attaching one takes the same rights as writing to it.
 */
describe('a cdn_key is attached only by someone who could commit to it', () => {
  beforeEach(() => {
    db.config.api.knownBucketInfoMap = {
      staging: { uri: 'staging' },
      hashstore: { uri: 'hashstore' },
      tmp: { uri: 'tmp', cdn: TMP },
      cdn: { uri: 'cdn', cdn: CDN },
      prv: { uri: 'prv', cdn: `${PRV}/` },
      pub: { uri: 'pub', cdn: PUB },
    };
  });

  /** 'ok', or the status of the thrown Response. */
  async function attach(ctx: any, cdn: string, cdnKey: string): Promise<'ok' | number> {
    const thrown = await caught(() => assertCanAttachCdnKey(ctx, cdn, cdnKey));
    if (thrown === undefined) return 'ok';
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }

  test("a user cannot attach another user's work's key (no signed link, no config read)", async () => {
    expect(await attach(await as.user('outsider'), PRV, KEY)).toBe(403);
    expect(await attach(await as.user('outsider'), `${PRV}/`, KEY)).toBe(403);
    expect(await attach(await as.user('owner'), PRV, OTHER_KEY)).toBe(403);
  });

  test('a viewer cannot attach the key of a work they only view', async () => {
    expect(await attach(await as.user('viewer'), PRV, KEY)).toBe(403);
  });

  test("a router's key is attached only by the router's creator", async () => {
    db.routers.push({ id: 'r-1', cdn: CDN, cdn_key: ROUTER_KEY, created_by_id: 'owner' });
    expect(await attach(await as.user('outsider'), CDN, ROUTER_KEY)).toBe(403);
    expect(await attach(await as.user('owner'), CDN, ROUTER_KEY)).toBe('ok');
  });

  const notUuids = [
    'sub',
    'sub.0190c3a4-0000-7000-8000-000000000001',
    'sub/0190c3a4-0000-7000-8000-000000000001',
    'a',
    'a.b',
    `${FRESH_KEY}/x`,
    `${FRESH_KEY}.x`,
    `../${FRESH_KEY}`,
    ` ${FRESH_KEY}`,
    '',
  ];
  for (const cdnKey of notUuids) {
    test(`cdn_key ${JSON.stringify(cdnKey)} is not a UUID: 400`, async () => {
      expect(await attach(await as.user('owner'), PRV, cdnKey)).toBe(400);
      expect(await attach(await as.user('admin'), PRV, cdnKey)).toBe(400);
    });
  }

  test('a cdn that is not one of the deployment’s CDN buckets is refused (400)', async () => {
    const ctx = await as.user('owner');
    expect(await attach(ctx, 'https://evil.test', FRESH_KEY)).toBe(400);
    expect(await attach(ctx, 'https://prv.scms.test.evil.test/', FRESH_KEY)).toBe(400);
  });

  test('CLI still works: a new work with the key it just staged (fresh), on each CDN bucket', async () => {
    const ctx = await as.user('outsider');
    // `curvenote submit` (prv, or tmp for a draft), `work push` (prv, --public: pub), deploy (cdn)
    for (const cdn of [PRV, `${PRV}/`, TMP, PUB, CDN]) {
      expect(await attach(ctx, cdn, FRESH_KEY), cdn).toBe('ok');
    }
  });

  test('a new version may reuse its own work’s key (`work register --cdn-key`), in its bucket', async () => {
    expect(await attach(await as.user('owner'), PRV, KEY)).toBe('ok');
    expect(await attach(await as.user('contributor'), PRV, KEY)).toBe('ok');
    expect(await attach(await as.user('owner'), PUB, KEY)).toBe(403);
  });

  test('the owner is not locked out: a refused attach writes nothing, so they still commit', async () => {
    expect(await attach(await as.user('outsider'), PRV, KEY)).toBe(403);
    expect(db.workVersions.filter((v) => v.cdn_key === KEY)).toHaveLength(1);
    expect(await commit(await as.user('owner'), PRV, KEY)).toBe('ok');
    expect(await attach(await as.user('owner'), PRV, KEY)).toBe('ok');
  });

  // An upper-case copy of a UUID is the same key to the CDN reader
  // and the checks, so attaching takes keys in lower case only (the routes lower-case them first)
  test('an upper-case copy of a key is refused (400), whoever asks', async () => {
    expect(await attach(await as.user('outsider'), PRV, KEY.toUpperCase())).toBe(400);
    expect(await attach(await as.user('owner'), PRV, KEY.toUpperCase())).toBe(400);
    expect(await attach(await as.user('outsider'), PRV, FRESH_KEY.toUpperCase())).toBe(400);
    expect(await attach(await as.user('admin'), PRV, OTHER_KEY.toUpperCase())).toBe(400);
  });

  test('a system admin attaches any UUID key (today’s access), never a non-UUID one', async () => {
    expect(await attach(await as.user('admin'), PRV, OTHER_KEY)).toBe('ok');
    expect(await attach(await as.user('admin'), PRV, 'sub')).toBe(400);
  });
});
