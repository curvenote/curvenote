/* eslint-disable import/no-extraneous-dependencies */
/**
 * `shadowCheckAny`, and the shadow on `canReadJob` and `canUpdateJob`
 * (`src/backend/loaders/jobs/access.server.ts`).
 *
 * `canReadJob` allows the job's owner, a system admin, and anyone who can read the submissions of
 * a site the job belongs to; the shadow decides the same read as `job:read` on the job (which the
 * owner holds through `jobOwnerGrants`) or `site:submissions:read` on one of the job's sites.
 * `canUpdateJob` allows a system admin, and the owner of a job the CLI drives; the shadow decides
 * it as `job:update` on the job, with the owner's grants only for a CLI-tracked type. The answers
 * do not change: only the system admin's bypass is recorded. A job handshake is not shadowed.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { job as jobScopes, site as siteScopes } from '@curvenote/scms-core/server';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  shadowCheckAny,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { canReadJob, canUpdateJob } from '../../src/backend/loaders/jobs/access.server.js';
import { FIXTURE_SITES, routeCtx, testConfig, users, TEST_IDS } from '../../src/testing/index.js';

const db = vi.hoisted(() => ({
  /** submission versions by job_id and by id, each with its submission's site */
  versionsByJob: new Map<string, { submission: { site: { id: string; name: string } } }>(),
}));

vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    submissionVersion: {
      findUnique: vi.fn(async ({ where }: { where: { job_id?: string; id?: string } }) =>
        where.job_id ? (db.versionsByJob.get(where.job_id) ?? null) : null,
      ),
    },
  })),
}));

const OWNER_ID = 'user-owner';

function jobRow(job_type: string, invoked_by_id: string | null = OWNER_ID) {
  return {
    id: `job-${job_type.toLowerCase()}`,
    job_type,
    invoked_by_id,
    payload: {},
    status: 'QUEUED',
    date_created: '2026-01-01T00:00:00.000Z',
    date_modified: '2026-01-01T00:00:00.000Z',
  } as any;
}

/** As `Context`'s user setter does: notes the user for a request with the shadow on. */
function seen<T extends object>(user: T): T {
  noteAuthzRequest(
    user,
    new Request(`${TEST_IDS.origin}/`),
    testConfig({ api: { authzShadow: 'log' } }),
  );
  return user;
}

function ctxFor(user: ReturnType<typeof users.user>) {
  return routeCtx({ user: seen(user) }) as any;
}

let records: AuthzShadowRecord[] = [];

beforeEach(() => {
  records = [];
  db.versionsByJob.clear();
  setAuthzShadowSink((record) => records.push(record));
});

afterEach(() => {
  setAuthzShadowSink(null);
});

describe('shadowCheckAny', () => {
  const site = { kind: 'site', id: FIXTURE_SITES.science.id } as const;
  const needs = () => [
    { scope: jobScopes.read, resource: { kind: 'job', id: 'job-1' } as const },
    { scope: siteScopes.submissions.read, resource: site },
  ];

  test('records nothing when any need is allowed and legacy is true', () => {
    shadowCheckAny('test', seen(users.siteMember(FIXTURE_SITES.science)), needs, true);
    expect(records).toEqual([]);
  });

  test('records nothing when no need is allowed and legacy is false', () => {
    shadowCheckAny('test', seen(users.user()), needs, false);
    expect(records).toEqual([]);
  });

  test('records the first need when none is allowed and legacy is true', () => {
    shadowCheckAny('test', seen(users.systemAdmin()), needs, true);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      helper: 'test',
      scope: jobScopes.read,
      resource: { kind: 'job', id: 'job-1' },
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('records the allowing need when one is allowed and legacy is false', () => {
    shadowCheckAny('test', seen(users.siteMember(FIXTURE_SITES.science)), needs, false);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      scope: siteScopes.submissions.read,
      resource: site,
      legacy: false,
      authorize: true,
    });
  });

  test('takes extra grants', () => {
    const extra = [
      {
        scope: jobScopes.read,
        resource: { kind: 'job', id: 'job-1' } as const,
        via: 'job_owner' as const,
      },
    ];
    shadowCheckAny('test', seen(users.user()), needs, true, { extra: () => extra });
    expect(records).toEqual([]);
  });

  test('a user object no request noted is not shadowed', () => {
    shadowCheckAny('test', users.systemAdmin(), needs, true);
    expect(records).toEqual([]);
  });

  test('a throwing needs or extra thunk never throws into the request and records nothing', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const admin = seen(users.systemAdmin());
    expect(() =>
      shadowCheckAny(
        'test',
        admin,
        () => {
          throw new Error('bad argument');
        },
        true,
      ),
    ).not.toThrow();
    expect(() =>
      shadowCheckAny('test', admin, needs, true, {
        extra: () => {
          throw new Error('bad argument');
        },
      }),
    ).not.toThrow();
    expect(records).toEqual([]);
    errorSpy.mockRestore();
  });
});

describe('canReadJob', () => {
  test('canReadJob for the owner: no record', async () => {
    const owner = { ...users.user(), id: OWNER_ID };
    await expect(canReadJob(ctxFor(owner), jobRow('CLI_CHECK'))).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test("canReadJob for site staff on the job's site: no record", async () => {
    const job = jobRow('CLI_CHECK');
    db.versionsByJob.set(job.id, { submission: { site: { ...FIXTURE_SITES.science } } });
    const staff = users.siteMember(FIXTURE_SITES.science);
    await expect(canReadJob(ctxFor(staff), job)).resolves.toBe(true);
    expect(records).toEqual([]);
  });

  test('canReadJob for a user with no claim on the job: false and no record', async () => {
    const job = jobRow('CLI_CHECK');
    db.versionsByJob.set(job.id, { submission: { site: { ...FIXTURE_SITES.science } } });
    await expect(canReadJob(ctxFor(users.siteMember(FIXTURE_SITES.other)), job)).resolves.toBe(
      false,
    );
    expect(records).toEqual([]);
  });

  test('canReadJob for a system admin: admin_bypass', async () => {
    await expect(canReadJob(ctxFor(users.systemAdmin()), jobRow('CLI_CHECK'))).resolves.toBe(true);
    const job = records.filter((r) => r.helper === 'canReadJob');
    expect(job).toHaveLength(1);
    expect(job[0]).toMatchObject({
      scope: jobScopes.read,
      resource: { kind: 'job', id: 'job-cli_check' },
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('a job handshake is not shadowed', async () => {
    const ctx = routeCtx({
      user: seen(users.serviceAccount()),
      handshake: { jobId: 'job-cli_check', jobType: 'CLI_CHECK' },
    }) as any;
    await canReadJob(ctx, jobRow('CLI_CHECK'));
    expect(records.filter((r) => r.helper === 'canReadJob')).toEqual([]);
  });
});

describe('canUpdateJob', () => {
  test('canUpdateJob for the owner of a CLI_CHECK job: no record', () => {
    const owner = { ...users.user(), id: OWNER_ID };
    expect(canUpdateJob(ctxFor(owner), jobRow('CLI_CHECK'))).toBe(true);
    expect(records).toEqual([]);
  });

  test('canUpdateJob for the owner of a CONVERTER_TASK job: false and no record', () => {
    const owner = { ...users.user(), id: OWNER_ID };
    expect(canUpdateJob(ctxFor(owner), jobRow('CONVERTER_TASK'))).toBe(false);
    expect(records).toEqual([]);
  });

  test('canUpdateJob for a system admin: admin_bypass', () => {
    expect(canUpdateJob(ctxFor(users.systemAdmin()), jobRow('CONVERTER_TASK'))).toBe(true);
    const job = records.filter((r) => r.helper === 'canUpdateJob');
    expect(job).toHaveLength(1);
    expect(job[0]).toMatchObject({
      scope: jobScopes.update,
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });
});
