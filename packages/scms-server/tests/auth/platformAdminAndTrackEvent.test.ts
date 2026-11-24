/* eslint-disable import/no-extraneous-dependencies */
/**
 * `withAppPlatformAdminContext` asks for `app:platform:admin` only (ADMIN holds it in its explicit
 * list, and the bypass passes it anyway).
 *
 * `Context.trackEvent(..., { ignoreAdmin: true })` leaves out the events of a holder of
 * `app:analytics:exclude`, checked without the bypass, not of the ADMIN role, so
 * the service account's events are still sent.
 *
 * The real wrapper, given a signed-in user API token: only the config, session store, database
 * and the system-role scope rows are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app, system } from '@curvenote/scms-core/server';
import {
  argsFor,
  caught,
  makeUser,
  testConfig,
  userToken,
  users,
  type FixtureUser,
} from '../../src/testing/index.js';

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
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: (state.user as FixtureUser | undefined)?.system_scopes ?? [],
      date_created: null,
      date_modified: null,
    })),
  };
});

import { Context, withAppPlatformAdminContext } from '../../src/backend/context.server.js';
import { setAuthzEnforceForTests } from '../../src/backend/authz/shadow.server.js';

async function platformAdmin(user: FixtureUser): Promise<'enters' | number> {
  state.user = user;
  const result = await caught(() =>
    withAppPlatformAdminContext(
      argsFor('GET', '/app/platform', { authorization: `Bearer ${userToken(user)}` }),
      { redirect: false },
    ),
  );
  if (result instanceof Response) return result.status;
  if (result instanceof Error) throw result;
  return 'enters';
}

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

describe('withAppPlatformAdminContext asks for app:platform:admin only (row 4)', () => {
  test('in bypass: the admin, the explicit admin and the platform admin enter; a user does not', async () => {
    expect(await platformAdmin(users.systemAdmin())).toBe('enters');
    expect(await platformAdmin(users.explicitAdmin())).toBe('enters');
    expect(await platformAdmin(users.platformAdmin())).toBe('enters');
    expect(await platformAdmin(users.user())).toBe(403);
  });

  test('with general: scopes: system:admin alone no longer enters; an admin without app:platform:admin does not', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(await platformAdmin(users.explicitAdmin())).toBe('enters');
    expect(await platformAdmin(users.platformAdmin())).toBe('enters');
    expect(await platformAdmin(users.systemAdminWithout(app.platform.admin))).toBe(403);
    expect(await platformAdmin(users.systemAdmin())).toBe(403);
    expect(await platformAdmin(users.user())).toBe(403);
  });
});

describe('Context.trackEvent ignoreAdmin reads app:analytics:exclude (row 5)', () => {
  function sent(user: FixtureUser): boolean {
    const trackEvent = vi.fn(async () => undefined);
    const ctx = new Context(
      testConfig({ api: { authzShadow: 'off' } }),
      {} as never,
      {} as never,
      new Request('https://scms.test/app', { method: 'POST' }),
      { segment: {}, trackEvent } as never,
    );
    ctx.user = user as never;
    return trackEvent.mock.calls.length > 0;
  }

  async function track(user: FixtureUser): Promise<boolean> {
    const trackEvent = vi.fn(async () => undefined);
    const ctx = new Context(
      testConfig({ api: { authzShadow: 'off' } }),
      {} as never,
      {} as never,
      new Request('https://scms.test/app', { method: 'POST' }),
      { segment: {}, trackEvent } as never,
    );
    ctx.user = user as never;
    await ctx.trackEvent('test-event' as never, {}, { ignoreAdmin: true });
    return trackEvent.mock.calls.length > 0;
  }

  test('the explicit admin is left out; a user and the service account are sent', async () => {
    expect(sent(users.user())).toBe(false); // setting the user sends nothing
    expect(await track(users.explicitAdmin())).toBe(false);
    expect(await track(users.user())).toBe(true);
    expect(await track(users.serviceAccount())).toBe(true);
  });

  test('a custom role holding app:analytics:exclude is left out; an admin without it is sent', async () => {
    expect(await track(users.customRole([app.analytics.exclude]))).toBe(false);
    expect(await track(users.systemAdminWithout(app.analytics.exclude))).toBe(true);
    // the role does not decide: an ADMIN row holding only system:admin is sent
    expect(
      await track(makeUser({ system_role: SystemRole.ADMIN, system_scopes: [system.admin] })),
    ).toBe(true);
  });

  test('the same with general: scopes', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(await track(users.explicitAdmin())).toBe(false);
    expect(await track(users.user())).toBe(true);
    expect(await track(users.serviceAccount())).toBe(true);
  });
});
