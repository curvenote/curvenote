/* eslint-disable import/no-extraneous-dependencies */
/**
 * `assertCanCommitToCdnKey` for a scoped job token. The token commits only into a key
 * its upload grant (`machine:uploads:commit`) lies under, in that grant's bucket, only into a key a
 * work version already uses (never a fresh one), and only when no other work and no router uses
 * the key. When the token names work versions (the converter's
 * `work_version` detail), the key must be one of theirs. It never falls through to the user rules:
 * the job token's context has no user, and the invoker's roles decide nothing.
 *
 * Every context comes from the real `withAPIWorkerContext`, given a real signed job token from
 * `@curvenote/scms-server/testing` and verified against the job rows below. Only the config,
 * session store and database are mocked; the database is a small in-memory fake.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProfileJob, TokenProfile } from '@curvenote/scms-core';
import { argsFor, caught, legacy, machine, testConfig, users } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  users: new Map<string, Row>(),
  jobs: new Map<string, Row>(),
  linkedJobs: [] as Row[],
  workVersions: [] as Row[],
  routers: [] as Row[],
  userRuleLookups: 0,
}));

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
        if (where?.id?.in) return db.workVersions.filter((r) => where.id.in.includes(r.id));
        return db.workVersions.filter((r) => matches(r, where));
      }),
    },
    workUser: {
      findMany: vi.fn(async () => {
        db.userRuleLookups += 1;
        return [];
      }),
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

import { withAPIWorkerContext } from '../../src/backend/jobTokenContext.server.js';
import { assertCanCommitToCdnKey } from '../../src/backend/uploads/commitAccess.server.js';
import { CORE_TOKEN_PROFILES } from '../../src/backend/jobs/profiles/index.js';

const PRV = 'https://prv.scms.test';
const PUB = 'https://pub.scms.test';
const BUCKET_BY_CDN: Record<string, string> = { [PRV]: 'prv', [PUB]: 'pub' };
const backend = {
  knownBucketFromCDN: (cdn: string) => BUCKET_BY_CDN[cdn.replace(/\/$/, '')] ?? null,
} as any;

const KEY = '0190c3a4-0000-7000-8000-00000000000a';
const OTHER_KEY = '0190c3a4-0000-7000-8000-00000000000b';
const FRESH_KEY = '0190c3a4-0000-7000-8000-00000000000f';

const JOB = 'job-convert-1';
const CONVERTER: ProfileJob = {
  id: JOB,
  type: 'CONVERTER_TASK',
  invokedBy: 'owner',
  workId: 'work-1',
  workVersionId: 'wv-1',
  upload: { cdn: PRV, keyPrefix: KEY },
};

const OPT_IN = { allowJobHandshake: true, allowJobToken: true } as const;

function addJob(id: string, job_type = 'CONVERTER_TASK') {
  db.jobs.set(id, { id, job_type, status: 'RUNNING', token_version: 1, payload: {} });
}

/** The context `POST /v1/uploads/commit` gets for a bearer token. */
function ctxFor(token: string) {
  return withAPIWorkerContext(
    argsFor('POST', '/v1/uploads/commit', { authorization: `Bearer ${token}` }),
    OPT_IN,
  );
}

async function tokenCtx(job: ProfileJob = CONVERTER, profile?: TokenProfile) {
  return ctxFor(
    await machine.jobToken(job, { profile: profile ?? CORE_TOKEN_PROFILES.CONVERTER_TASK }),
  );
}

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
  db.routers.length = 0;
  db.userRuleLookups = 0;
  db.users.set('sa-1', users.serviceAccount());
  addJob(JOB);
  // The converter's work version, on the private bucket; another work's version
  db.workVersions.push({ id: 'wv-1', work_id: 'work-1', cdn: PRV, cdn_key: KEY });
  db.workVersions.push({ id: 'wv-2', work_id: 'work-2', cdn: PRV, cdn_key: OTHER_KEY });

  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('a job token commits only under its upload grant', () => {
  test("commits into the token's version key", async () => {
    const ctx = await tokenCtx();
    expect(ctx.authorized.job).toBe(true);
    expect(ctx.user).toBeUndefined();
    expect(await commit(ctx, PRV, KEY)).toBe('ok');
    // The bucket is compared, not the spelling of the cdn
    expect(await commit(ctx, `${PRV}/`, KEY)).toBe('ok');
  });

  test('refuses another key (403)', async () => {
    expect(await commit(await tokenCtx(), PRV, OTHER_KEY)).toBe(403);
  });

  test('refuses the right key on another cdn (403)', async () => {
    expect(await commit(await tokenCtx(), PUB, KEY)).toBe(403);
  });

  test('refuses a key another work or a router also uses (403)', async () => {
    const ctx = await tokenCtx();
    db.workVersions.push({ id: 'wv-3', work_id: 'work-3', cdn: PRV, cdn_key: KEY });
    expect(await commit(ctx, PRV, KEY)).toBe(403);
    db.workVersions.pop();
    db.routers.push({ id: 'router-1', cdn: PRV, cdn_key: KEY, created_by_id: 'owner' });
    expect(await commit(ctx, PRV, KEY)).toBe(403);
  });

  test('refuses a fresh key nothing uses yet, even under its grant (403)', async () => {
    const ctx = await tokenCtx({ ...CONVERTER, upload: { cdn: PRV, keyPrefix: FRESH_KEY } });
    expect(await commit(ctx, PRV, FRESH_KEY)).toBe(403);
  });

  test('refuses a token whose upload grant is for a key another version of its own work uses, when it names a work version that is not that one (403)', async () => {
    db.workVersions.push({ id: 'wv-1b', work_id: 'work-1', cdn: PRV, cdn_key: FRESH_KEY });
    const ctx = await tokenCtx({ ...CONVERTER, upload: { cdn: PRV, keyPrefix: FRESH_KEY } });
    expect(await commit(ctx, PRV, FRESH_KEY)).toBe(403);
  });

  test('refuses a token with no upload grant (403)', async () => {
    const ctx = await tokenCtx({ ...CONVERTER, upload: undefined });
    expect(await commit(ctx, PRV, KEY)).toBe(403);
  });

  test('refuses a grant on a prefix that only starts like the key (w1/v1 is not w1/v10)', async () => {
    // A grant on KEY + '0' must not reach KEY, nor the other way round
    const ctx = await tokenCtx({ ...CONVERTER, upload: { cdn: PRV, keyPrefix: `${KEY}0` } });
    expect(await commit(ctx, PRV, KEY)).toBe(403);
  });

  test('an upload grant on a folder under the key commits into that key when the token names no work version', async () => {
    const profile: TokenProfile = {
      jobType: 'CONVERTER_TASK',
      client: 'test-worker',
      ttlSeconds: 3600,
      renewable: false,
      details: (job) => [
        { type: 'job', id: job.id, actions: ['update'] },
        {
          type: 'upload',
          cdn: PRV,
          key_prefix: `${KEY}/generated/run-1/`,
          actions: ['stage', 'commit'],
        },
      ],
    };
    const ctx = await tokenCtx(CONVERTER, profile);
    expect(await commit(ctx, PRV, KEY)).toBe('ok');
    expect(await commit(ctx, PRV, OTHER_KEY)).toBe(403);
  });

  test('never consults the user rules', async () => {
    // The invoker is a system admin; the token has no upload grant: still refused, and no work
    // role is ever looked up
    db.users.set('admin', { ...users.systemAdmin(), id: 'admin' });
    const ctx = await tokenCtx({ ...CONVERTER, invokedBy: 'admin', upload: undefined });
    expect(await commit(ctx, PRV, KEY)).toBe(403);
    expect(await commit(ctx, PRV, FRESH_KEY)).toBe(403);
    expect(db.userRuleLookups).toBe(0);
  });

  test('a token for a finished job never reaches the check (401 at verification)', async () => {
    db.jobs.set(JOB, { ...db.jobs.get(JOB), status: 'COMPLETED' });
    const thrown = await caught(async () => tokenCtx());
    expect((thrown as Response).status).toBe(401);
  });

  test('the legacy handshake path is unchanged: its linked version’s key, as today', async () => {
    db.linkedJobs.push({ id: 'lj-1', job_id: JOB, work_version_id: 'wv-1' });
    const ctx = await withAPIWorkerContext(
      argsFor('POST', '/v1/uploads/commit', {
        authorization: `Bearer ${legacy.jobToken(JOB, 'CONVERTER_TASK')}`,
      }),
      OPT_IN,
    );
    expect(ctx.authorized.handshake).toBe(true);
    expect(await commit(ctx, PRV, KEY)).toBe('ok');
    expect(await commit(ctx, PRV, OTHER_KEY)).toBe(403);
  });
});
