/**
 * The access diff, over fixture users and a fake database. For each check, today's
 * helpers (`legacy`) against `decide(principalForUser(user))` (`authorize`), with the shadow's
 * reason for each difference. The seeded-database run is
 * platform/scms/tests/integration/auth/access-diff.spec.ts, in `E2E · scms`.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app, flattenScopeTree, job, site, system, work } from '@curvenote/scms-core/server';
import {
  AccessDiffWriteRefused,
  diffUserAccess,
  enumerateChecks,
  runAccessDiff,
  type AccessDiffRow,
} from '../../src/backend/accessDiff.server.js';
import {
  noteAuthzRequest,
  setAuthzShadowSink,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';
import { userHasSiteScope } from '../../src/backend/scopes.helpers.server.js';
import { DEFAULT_SYSTEM_ROLE_SCOPES } from '../../src/backend/roles.server.js';
import {
  FIXTURE_SITES,
  FIXTURE_WORKS,
  TEST_IDS,
  makeUser,
  runAccessDiffWithHooks,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';
import * as scmsServer from '../../src/index.js';

const SITES = [FIXTURE_SITES.science, FIXTURE_SITES.other];
const WORKS = [FIXTURE_WORKS.mine, FIXTURE_WORKS.other];
const SITE_SCOPES = flattenScopeTree(site);
const WORK_SCOPES = flattenScopeTree(work.id);
const PLATFORM_SCOPES = [
  ...new Set([...flattenScopeTree({ system, app, job }), work.create, work.list]),
];

const checks = (extraScopes?: string[]) =>
  enumerateChecks({ sites: SITES, works: WORKS, extraScopes });

function shadowOn(on: boolean) {
  noteAuthzRequest(undefined, new Request(`${TEST_IDS.origin}/`), {
    api: { authzShadow: on ? 'log' : 'off' },
  });
}

/** A system admin a request noted with the shadow on, as Context's user setter does. */
function notedAdmin() {
  const admin = users.systemAdmin();
  noteAuthzRequest(admin, new Request(`${TEST_IDS.origin}/`), { api: { authzShadow: 'log' } });
  return admin;
}

afterEach(() => {
  shadowOn(false);
  setAuthzShadowSink(null);
});

describe('enumerateChecks', () => {
  test('enumerateChecks covers site scopes by id and by name, work scopes on own and sampled works, platform scopes', () => {
    const all = checks(['test:extra', system.admin]);
    const siteById = all.filter((c) => c.helper === 'userHasSiteScope');
    const siteByName = all.filter((c) => c.helper === 'userHasScope' && c.siteName);
    const workChecks = all.filter((c) => c.helper === 'userHasWorkScope');
    const platform = all.filter((c) => c.helper === 'userHasScope' && !c.siteName);

    expect(siteById).toHaveLength(SITE_SCOPES.length * SITES.length);
    expect(siteByName).toHaveLength(SITE_SCOPES.length * SITES.length);
    expect(workChecks).toHaveLength(WORK_SCOPES.length * WORKS.length);
    // extraScopes are added once; one already listed is not repeated
    expect(platform).toHaveLength(PLATFORM_SCOPES.length + 1);
    expect(all).toHaveLength(
      2 * SITE_SCOPES.length * SITES.length +
        WORK_SCOPES.length * WORKS.length +
        PLATFORM_SCOPES.length +
        1,
    );

    expect(siteById).toContainEqual({
      helper: 'userHasSiteScope',
      scope: site.read,
      siteId: FIXTURE_SITES.other.id,
    });
    expect(siteByName).toContainEqual({
      helper: 'userHasScope',
      scope: site.read,
      siteName: FIXTURE_SITES.science.name,
    });
    expect(workChecks).toContainEqual({
      helper: 'userHasWorkScope',
      scope: work.id.read,
      workId: FIXTURE_WORKS.mine.id,
    });
    expect(platform.map((c) => c.scope)).toEqual(
      expect.arrayContaining([
        system.admin,
        job.read,
        job.update,
        work.create,
        work.list,
        'test:extra',
      ]),
    );
  });
});

describe('diffUserAccess', () => {
  test("a site admin has no difference on its site's scopes", () => {
    const rows = diffUserAccess(users.siteAdmin(FIXTURE_SITES.science), checks());
    const onScience = rows.filter(
      (r) =>
        ('siteId' in r.check && r.check.siteId === FIXTURE_SITES.science.id) ||
        ('siteName' in r.check && r.check.siteName === FIXTURE_SITES.science.name),
    );
    expect(onScience).toEqual([]);
  });

  test('a plain user and a work owner have no difference at all', () => {
    expect(diffUserAccess(users.user(), checks())).toEqual([]);
    expect(diffUserAccess(users.workOwner(FIXTURE_WORKS.mine), checks())).toEqual([]);
  });

  test('a system admin differs only with admin_bypass', () => {
    const rows = diffUserAccess(users.systemAdmin(), checks());
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['admin_bypass']));
    expect(rows.every((r) => r.legacy && !r.authorize)).toBe(true);
    // Every site and work check, at least: the bypass is all that lets them through
    expect(rows.filter((r) => r.check.helper === 'userHasWorkScope')).toHaveLength(
      WORK_SCOPES.length * WORKS.length,
    );
  });

  test('the service account differs only with service_account', () => {
    const rows = diffUserAccess(users.serviceAccount(), checks(), {
      serviceAccountId: TEST_IDS.serviceAccount,
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['service_account']));
  });

  test('without the service account id, it reads as admin_bypass', () => {
    const rows = diffUserAccess(users.serviceAccount(), checks());
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['admin_bypass']));
  });

  test('a custom role with raw site:read differs with custom_role_all_grant on every site', () => {
    const rows = diffUserAccess(users.customRole([site.read]), checks());
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['custom_role_all_grant']));
    expect(rows.every((r) => r.check.scope === site.read && !r.legacy && r.authorize)).toBe(true);
    const sitesHit = new Set(rows.map((r) => ('siteId' in r.check ? r.check.siteId : undefined)));
    expect(sitesHit).toEqual(new Set(SITES.map((s) => s.id)));
  });

  test('a system role scope row with a raw work scope differs with system_role_all_grant', () => {
    const user = makeUser({ system_scopes: [work.id.read] });
    const rows = diffUserAccess(user, checks());
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['system_role_all_grant']));
    expect(rows).toHaveLength(WORKS.length);
  });

  test('diffUserAccess emits no shadow record even with the shadow on', () => {
    const records: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => records.push(record));
    shadowOn(true);
    const admin = notedAdmin();
    const rows = diffUserAccess(admin, checks());
    expect(rows.length).toBeGreaterThan(0);
    expect(records).toEqual([]);
    // The shadow is back on afterwards: the same helper call outside the diff records
    userHasSiteScope(admin, site.read, FIXTURE_SITES.science.id);
    expect(records).toHaveLength(1);
  });

  test('the shadow stays as it was when a check throws', () => {
    const records: AuthzShadowRecord[] = [];
    setAuthzShadowSink((record) => records.push(record));
    shadowOn(true);
    const broken = { ...users.user(), site_roles: null } as unknown as FixtureUser;
    expect(() => diffUserAccess(broken, checks())).toThrow();
    userHasSiteScope(notedAdmin(), site.read, FIXTURE_SITES.science.id);
    expect(records).toHaveLength(1);
  });

  test('rows hold no email or display name', () => {
    const user = makeUser({
      system_role: SystemRole.ADMIN,
      system_scopes: [system.admin],
      email: 'person@example.test',
      display_name: 'Person Name',
    });
    const rows = diffUserAccess(user, checks());
    expect(rows.length).toBeGreaterThan(0);
    const text = JSON.stringify(rows);
    expect(text).not.toContain('person@example.test');
    expect(text).not.toContain('Person Name');
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(
        ['authorize', 'check', 'legacy', 'reason', 'system_role', 'user_id'].sort(),
      );
      expect(row.user_id).toBe(user.id);
      expect(row.system_role).toBe(SystemRole.ADMIN);
    }
  });
});

/**
 * A database the run may only read. Every call is recorded; the transaction client is what
 * runAccessDiff receives inside `$transaction`, so a write it attempts lands here.
 */
function fakeDb(opts: {
  users: FixtureUser[];
  sites?: { id: string; name: string }[];
  works?: { id: string }[];
  systemRoleScopes?: { role: SystemRole; scopes: string[] }[];
}) {
  const calls: string[] = [];
  const write = vi.fn(async () => {
    calls.push('write');
    return {};
  });
  const model = <T>(name: string, rows: () => T[]) => ({
    findMany: vi.fn(async (args: any = {}) => {
      calls.push(`${name}.findMany`);
      let out = rows();
      if (args.where?.id?.in) out = out.filter((r: any) => args.where.id.in.includes(r.id));
      if (args.where?.id?.gt) out = out.filter((r: any) => r.id > args.where.id.gt);
      if (args.where?.name?.in) out = out.filter((r: any) => args.where.name.in.includes(r.name));
      if (args.orderBy?.id === 'asc')
        out = [...out].sort((a: any, b: any) => (a.id < b.id ? -1 : 1));
      if (args.take) out = out.slice(0, args.take);
      return out;
    }),
    create: write,
    update: write,
    upsert: write,
    delete: write,
    deleteMany: write,
    updateMany: write,
    createMany: write,
  });
  const strip = (u: FixtureUser) => {
    // As the database returns a user: no system_scopes (getUserById adds them)
    const { system_scopes: _drop, ...rest } = u as FixtureUser & { system_scopes?: unknown };
    return rest;
  };
  const tx = {
    $executeRawUnsafe: vi.fn(async (sql: string) => {
      calls.push(`sql:${sql}`);
      return 0;
    }),
    $executeRaw: write,
    user: model('user', () => opts.users.map(strip)),
    site: model('site', () => opts.sites ?? SITES),
    work: model('work', () => opts.works ?? WORKS),
    systemRoleScope: model('systemRoleScope', () => opts.systemRoleScopes ?? []),
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (client: unknown) => Promise<unknown>) => {
      calls.push('transaction');
      return fn(tx);
    }),
    user: tx.user,
  };
  return { prisma, tx, calls, write };
}

describe('runAccessDiff', () => {
  test('a batch runs in one transaction whose first statement is SET TRANSACTION READ ONLY', async () => {
    const db = fakeDb({ users: [users.systemAdmin()] });
    await runAccessDiff(db.prisma as any, {}, () => {});
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(db.calls[0]).toBe('transaction');
    expect(db.calls[1]).toBe('sql:SET TRANSACTION READ ONLY');
    expect(db.calls.filter((c) => c.startsWith('sql:'))).toEqual(['sql:SET TRANSACTION READ ONLY']);
    expect(db.write).not.toHaveBeenCalled();
    // Nothing is read outside the transaction
    expect(db.prisma.user.findMany.mock.invocationCallOrder[0]).toBeGreaterThan(
      db.prisma.$transaction.mock.invocationCallOrder[0],
    );
  });

  test('a write attempted inside the transaction is refused before it reaches the database', async () => {
    const db = fakeDb({ users: [users.user()] });
    for (const attempt of [
      (tx: any) => tx.user.update({ where: { id: 'x' }, data: {} }),
      (tx: any) => tx.user.deleteMany({}),
      (tx: any) => tx.site.create({ data: {} }),
      (tx: any) => tx.$executeRawUnsafe('UPDATE "User" SET disabled = true'),
      (tx: any) => tx.$executeRaw`DELETE FROM "User"`,
      (tx: any) => tx.$queryRawUnsafe('DELETE FROM "User"'),
    ]) {
      await expect(
        runAccessDiffWithHooks(db.prisma as any, {}, () => {}, { onTransaction: attempt }),
      ).rejects.toBeInstanceOf(AccessDiffWriteRefused);
    }
    expect(db.write).not.toHaveBeenCalled();
  });

  test('the read client has no descriptor, key or `in` that reaches the transaction client', async () => {
    const db = fakeDb({ users: [users.user()] });
    const seen: Record<string, unknown> = {};
    await runAccessDiffWithHooks(db.prisma as any, {}, () => {}, {
      onTransaction: async (tx: any) => {
        for (const prop of ['_originalClient', '_appliedParent', '_engine', '$queryRawUnsafe']) {
          seen[`descriptor ${prop}`] = Object.getOwnPropertyDescriptor(tx, prop);
          seen[`in ${prop}`] = prop in tx;
          seen[`get ${prop}`] = typeof tx[prop];
        }
        seen.ownKeys = Reflect.ownKeys(tx);
        seen.modelKeys = Reflect.ownKeys(tx.user);
        seen['descriptor user.update'] = Object.getOwnPropertyDescriptor(tx.user, 'update');
        seen['descriptor user'] = Object.getOwnPropertyDescriptor(tx, 'user');
        seen.constructor = typeof tx.constructor;
        seen.proto = Object.getPrototypeOf(tx);
        seen.read = Array.isArray(await tx.user.findMany({ where: {} }));
      },
    });
    expect(seen).toEqual({
      'descriptor _originalClient': undefined,
      'in _originalClient': false,
      'get _originalClient': 'undefined',
      'descriptor _appliedParent': undefined,
      'in _appliedParent': false,
      'get _appliedParent': 'undefined',
      'descriptor _engine': undefined,
      'in _engine': false,
      'get _engine': 'undefined',
      'descriptor $queryRawUnsafe': undefined,
      'in $queryRawUnsafe': false,
      'get $queryRawUnsafe': 'function',
      ownKeys: [],
      modelKeys: [],
      'descriptor user.update': undefined,
      'descriptor user': undefined,
      constructor: 'undefined',
      proto: null,
      read: true,
    });
  });

  test('the public runAccessDiff takes no onTransaction hook; the testing export does', async () => {
    const hook = vi.fn(async () => undefined);
    const db = fakeDb({ users: [users.user()] });
    await runAccessDiff(db.prisma as any, { onTransaction: hook } as any, () => {});
    expect(hook).not.toHaveBeenCalled();
    expect('runAccessDiffWithHooks' in scmsServer).toBe(false);
    expect(typeof scmsServer.runAccessDiff).toBe('function');
  });

  test('each batch of users is its own read-only transaction', async () => {
    const many = Array.from({ length: 450 }, (_, i) =>
      makeUser({ id: `user-${String(i).padStart(4, '0')}` }),
    );
    const db = fakeDb({ users: many });
    const summary = await runAccessDiff(db.prisma as any, {}, () => {});
    expect(summary.users).toBe(450);
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(3);
    const starts = db.calls.flatMap((call, i) => (call === 'transaction' ? [db.calls[i + 1]] : []));
    expect(starts).toEqual(Array(3).fill('sql:SET TRANSACTION READ ONLY'));
  }, 30_000);

  test('batchSize sets the users per transaction', async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      makeUser({ id: `user-${String(i).padStart(4, '0')}` }),
    );
    const db = fakeDb({ users: many });
    const summary = await runAccessDiff(db.prisma as any, { batchSize: 10 }, () => {});
    expect(summary.users).toBe(25);
    expect(db.prisma.$transaction).toHaveBeenCalledTimes(3);
    expect(db.tx.user.findMany.mock.calls.map(([args]: any[]) => args.take)).toEqual([10, 10, 10]);
  });

  test('the sites filter limits the site checks to the named sites', async () => {
    const db = fakeDb({ users: [users.customRole([site.read])] });
    const rows: AccessDiffRow[] = [];
    const summary = await runAccessDiff(
      db.prisma as any,
      { sites: [FIXTURE_SITES.science.name] },
      (row) => rows.push(row),
    );
    expect(summary.byReason.custom_role_all_grant).toBe(1);
    const siteIds = new Set(
      rows.flatMap((r) => (r.check.helper === 'userHasSiteScope' ? [r.check.siteId] : [])),
    );
    expect(siteIds).toEqual(new Set([FIXTURE_SITES.science.id]));
    expect(db.tx.site.findMany.mock.calls[0][0].where).toEqual({
      name: { in: [FIXTURE_SITES.science.name] },
    });
  });

  test('a site name the database does not know is refused', async () => {
    const db = fakeDb({ users: [users.user()] });
    await expect(
      runAccessDiff(db.prisma as any, { sites: ['no-such-site'] }, () => {}),
    ).rejects.toThrow(/no-such-site/);
  });

  test('reads users in pages of 200, by id', async () => {
    const many = Array.from({ length: 450 }, (_, i) =>
      makeUser({ id: `user-${String(i).padStart(4, '0')}` }),
    );
    const db = fakeDb({ users: many });
    const summary = await runAccessDiff(db.prisma as any, {}, () => {});
    expect(summary.users).toBe(450);
    const pages = db.tx.user.findMany.mock.calls.map(([args]: any[]) => args);
    expect(pages).toHaveLength(3);
    for (const args of pages) {
      expect(args.take).toBe(200);
      expect(args.orderBy).toEqual({ id: 'asc' });
      expect(args.include).toMatchObject({
        site_roles: { include: { site: expect.anything() } },
        work_roles: true,
        roles: { include: { role: true } },
      });
    }
    expect(pages[1].where.id.gt).toBe('user-0199');
  }, 30_000);

  test('summarises by reason and by system role, and passes each difference to onRow', async () => {
    const admin = users.systemAdmin();
    const custom = users.customRole([site.read]);
    const db = fakeDb({
      users: [admin, custom, users.user()],
      systemRoleScopes: [{ role: SystemRole.ADMIN, scopes: [system.admin] }],
    });
    const rows: AccessDiffRow[] = [];
    const summary = await runAccessDiff(db.prisma as any, {}, (row) => rows.push(row));
    expect(summary.users).toBe(3);
    expect(summary.differences).toBe(rows.length);
    expect(summary.checks).toBe(3 * checks().length);
    expect(summary.byReason.admin_bypass).toBeGreaterThan(0);
    expect(summary.byReason.custom_role_all_grant).toBe(SITES.length);
    expect(summary.byReason.unexplained).toBe(0);
    expect(summary.byReason.service_account).toBe(0);
    expect(summary.bySystemRole.ADMIN.admin_bypass).toBe(summary.byReason.admin_bypass);
    expect(summary.bySystemRole.USER.custom_role_all_grant).toBe(SITES.length);
  });

  test('system scopes come from the SystemRoleScope row, as getUserById sets them', async () => {
    const admin = users.systemAdmin();
    // An ADMIN row without system:admin: no bypass, so no difference
    const without = fakeDb({
      users: [admin],
      systemRoleScopes: [{ role: SystemRole.ADMIN, scopes: [app.platform.admin] }],
    });
    expect((await runAccessDiff(without.prisma as any, {}, () => {})).differences).toBe(0);
    // A USER row that tries to grant system:admin: dropped, so no difference either
    const user = users.user();
    const sneaky = fakeDb({
      users: [user],
      systemRoleScopes: [{ role: SystemRole.USER, scopes: [system.admin] }],
    });
    expect((await runAccessDiff(sneaky.prisma as any, {}, () => {})).differences).toBe(0);
    // No row: the code default, which for ADMIN holds system:admin
    const fallback = fakeDb({ users: [users.systemAdmin()] });
    expect(DEFAULT_SYSTEM_ROLE_SCOPES[SystemRole.ADMIN]).toContain(system.admin);
    expect(
      (await runAccessDiff(fallback.prisma as any, {}, () => {})).byReason.admin_bypass,
    ).toBeGreaterThan(0);
  });

  test("work checks are the user's works and the first workSample other works by id", async () => {
    const owner = users.workOwner({ id: 'work-zzz' });
    const works = ['work-a', 'work-b', 'work-c', 'work-d', 'work-zzz'].map((id) => ({ id }));
    const db = fakeDb({
      users: [owner],
      works,
      systemRoleScopes: [{ role: SystemRole.USER, scopes: [work.id.read] }],
    });
    const rows: AccessDiffRow[] = [];
    await runAccessDiff(db.prisma as any, { workSample: 2 }, (row) => rows.push(row));
    const worked = new Set(
      rows.flatMap((r) => (r.check.helper === 'userHasWorkScope' ? [r.check.workId] : [])),
    );
    // work:read through the USER row's all grant differs on every checked work but the owned one
    expect(worked).toEqual(new Set(['work-a', 'work-b']));
    const workQuery = db.tx.work.findMany.mock.calls[0][0];
    expect(workQuery).toMatchObject({ orderBy: { id: 'asc' }, take: 2 });
  });

  test('userIds limits the run to those users; serviceAccountId names the service account', async () => {
    const sa = users.serviceAccount();
    const db = fakeDb({
      users: [sa, users.systemAdmin()],
      systemRoleScopes: [{ role: SystemRole.SYSTEM_SERVICE, scopes: [system.admin] }],
    });
    const summary = await runAccessDiff(
      db.prisma as any,
      { userIds: [sa.id], serviceAccountId: sa.id },
      () => {},
    );
    expect(summary.users).toBe(1);
    expect(summary.byReason.service_account).toBe(summary.differences);
    expect(summary.differences).toBeGreaterThan(0);
  });
});
