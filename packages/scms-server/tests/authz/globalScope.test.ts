/* eslint-disable import/no-extraneous-dependencies */
/**
 * `withAppSiteContext`, `withAPISiteContext` and `withAppWorkContext` let a user
 * with no role on the site or work past the "no role, 404" check (and, in `withAppSiteContext`,
 * past the scope check) when `userHasGlobalScope` says so, not when `system_role === ADMIN`.
 *
 * bypass: the holder of system:admin passes, the submissions service account included (its
 * handshake requests do reach these wrappers); an ADMIN whose row lacks system:admin does not.
 * site / work: scopes: an `all` grant of one of the route's scopes passes, from a system role or
 * a custom role, and nothing else does.
 *
 * The real wrappers, given a signed-in user API token: only the config, session store, database
 * and the system-role scope rows are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { app, site, system, work } from '@curvenote/scms-core/server';
import {
  argsFor,
  caught,
  testConfig,
  userToken,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';

const SITE = {
  id: 'site-closed',
  name: 'closed-site',
  title: 'Closed',
  private: true,
  restricted: true,
  external: false,
  metadata: {},
};
// Work ids are UUIDs; the context rejects anything else before hitting the database
const WORK = { id: '018b9034-d660-7a20-9135-5794c1eb0bf0' };

const state = vi.hoisted(() => ({ user: undefined as unknown }));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => testConfig({ api: { authzShadow: 'off' } })),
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
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.user && (state.user as FixtureUser).id === where.id
          ? structuredClone(state.user)
          : null,
      ),
    },
  })),
}));
vi.mock('../../src/backend/roles.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    // The loaded user's own system scopes stand in for its SystemRoleScope row
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: (state.user as FixtureUser | undefined)?.system_scopes ?? [],
      date_created: null,
      date_modified: null,
    })),
  };
});
vi.mock('../../src/backend/loaders/sites/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSite: vi.fn(async (name: string) => (name === SITE.name ? { ...SITE } : null)),
}));
vi.mock('../../src/backend/loaders/works/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetWork: vi.fn(async (id: string) => (id === WORK.id ? { ...WORK, versions: [] } : null)),
}));

import { withAPISiteContext, withAppSiteContext } from '../../src/backend/context.site.server.js';
import { withAppWorkContext } from '../../src/backend/context.work.server.js';
import { setAuthzEnforceForTests } from '../../src/backend/authz/shadow.server.js';

type Outcome = 'enters' | 404 | 403 | 401;

function args(path: string, params: Record<string, string>, user: FixtureUser) {
  state.user = user;
  return argsFor('GET', path, { authorization: `Bearer ${userToken(user)}`, params });
}

async function outcome(run: () => Promise<unknown>): Promise<Outcome> {
  const result = await caught(run);
  if (result instanceof Response) return result.status as Outcome;
  if (result instanceof Error) throw result;
  return 'enters';
}

const appSite = (user: FixtureUser) =>
  outcome(() =>
    withAppSiteContext(
      args(`/app/sites/${SITE.name}`, { siteName: SITE.name }, user),
      [site.read],
      {
        redirect: false,
      },
    ),
  );
const apiSite = (user: FixtureUser) =>
  outcome(() =>
    withAPISiteContext(args(`/v1/sites/${SITE.name}`, { siteName: SITE.name }, user), [site.read]),
  );
const appWork = (user: FixtureUser) =>
  outcome(() =>
    withAppWorkContext(args(`/app/works/${WORK.id}`, { workId: WORK.id }, user), [work.id.read], {
      redirect: false,
    }),
  );

beforeEach(() => {
  setAuthzEnforceForTests(null);
  for (const level of ['warn', 'log', 'error', 'info'] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});
afterEach(() => {
  setAuthzEnforceForTests(null);
  vi.restoreAllMocks();
});

const siteAdminHere = () => users.siteAdmin({ id: SITE.id, name: SITE.name, title: SITE.title });
const ownerHere = () => users.workOwner(WORK);

describe('withAppSiteContext and withAPISiteContext (rows 1 and 2)', () => {
  test.each([
    ['withAppSiteContext', appSite],
    ['withAPISiteContext', apiSite],
  ] as const)('%s in bypass', async (_name, run) => {
    // ADMIN with system:admin and no site role enters the site (bypass)
    expect(await run(users.systemAdmin())).toBe('enters');
    expect(await run(users.explicitAdmin())).toBe('enters');
    // An ADMIN row without system:admin gets 404. The service account (system:admin only)
    // enters: it does reach these wrappers, on its handshake requests, and passes through the
    // bypass until a site mode is scopes
    expect(await run(users.systemAdminWithout(system.admin))).toBe(404);
    expect(await run(users.serviceAccount())).toBe('enters');
    // USER with a custom role holding raw site:read and no site role gets 404 in bypass
    expect(await run(users.customRole([site.read]))).toBe(404);
    expect(await run(users.user())).toBe(404);
    expect(await run(siteAdminHere())).toBe('enters');
  });

  test.each([
    ['withAppSiteContext', appSite],
    ['withAPISiteContext', apiSite],
  ] as const)('%s with site: scopes', async (_name, run) => {
    setAuthzEnforceForTests({ site: 'scopes' });
    expect(await run(users.explicitAdmin())).toBe('enters');
    // The custom role's raw site:read is a grant on every site
    expect(await run(users.customRole([site.read]))).toBe('enters');
    // system:admin alone grants nothing else
    expect(await run(users.systemAdmin())).toBe(404);
    expect(await run(users.serviceAccount())).toBe(404);
    expect(await run(users.systemAdminWithout(site.read))).toBe(404);
    expect(await run(users.user())).toBe(404);
    expect(await run(siteAdminHere())).toBe('enters');
  });

  test('withAppSiteContext: a holder of another all grant passes the no-role check and is refused the scope (403)', async () => {
    setAuthzEnforceForTests({ site: 'scopes' });
    const holder = users.customRole([site.update]);
    expect(
      await outcome(() =>
        withAppSiteContext(
          args(`/app/sites/${SITE.name}`, { siteName: SITE.name }, holder),
          [site.update, site.read],
          { redirect: false },
        ),
      ),
    ).toBe('enters');
    expect(await appSite(holder)).toBe(404);
  });

  test('a platform admin (app:platform:admin) is a user like any other here', async () => {
    expect(await appSite(users.customRole([app.platform.admin]))).toBe(404);
  });
});

describe('withAppWorkContext (row 3)', () => {
  test('in bypass', async () => {
    expect(await appWork(users.systemAdmin())).toBe('enters');
    expect(await appWork(users.explicitAdmin())).toBe('enters');
    expect(await appWork(users.systemAdminWithout(system.admin))).toBe(404);
    expect(await appWork(users.customRole([work.id.read]))).toBe(404);
    expect(await appWork(users.user())).toBe(404);
    expect(await appWork(ownerHere())).toBe('enters');
  });

  test('with work: scopes', async () => {
    setAuthzEnforceForTests({ work: 'scopes' });
    expect(await appWork(users.explicitAdmin())).toBe('enters');
    expect(await appWork(users.customRole([work.id.read]))).toBe('enters');
    expect(await appWork(users.systemAdmin())).toBe(404);
    expect(await appWork(users.systemAdminWithout(work.id.read))).toBe(404);
    expect(await appWork(users.user())).toBe(404);
    expect(await appWork(ownerHere())).toBe('enters');
  });
});
