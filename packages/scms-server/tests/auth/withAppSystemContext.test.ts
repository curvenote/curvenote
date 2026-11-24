/* eslint-disable import/no-extraneous-dependencies */
/**
 * `withAppSystemContext(args, scopes, opts)` is the admin gate (`withAppAdminContext`,
 * `system:admin`) and then the screen's own scopes (`userHasScopes`). A system admin passes every
 * scope through the bypass, so the scope half is pinned here by refusing one scope in
 * `userHasScopes`, as a principal without the bypass would be refused.
 *
 * The real wrapper, given a signed-in session: only the config, session store, database and the
 * system-role scope rows are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app, system } from '@curvenote/scms-core/server';
import { argsFor, caught, makeUser, testConfig, users } from '../../src/testing/index.js';
import type { FixtureUser } from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  user: undefined as unknown,
  refused: undefined as string | undefined,
  userHasScopesCalls: [] as string[][],
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => testConfig()),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({
      get: (key: string) =>
        key === 'user' && state.user ? { userId: (state.user as FixtureUser).id } : undefined,
    })),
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
        state.user && (state.user as FixtureUser).id === where.id ? state.user : null,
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
vi.mock('../../src/backend/scopes.helpers.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    // As a principal without the bypass would be refused: one scope, chosen per test
    userHasScopes: vi.fn((user: unknown, scopes: string[], siteName?: string) => {
      state.userHasScopesCalls.push([...scopes]);
      if (state.refused && scopes.includes(state.refused)) return false;
      return actual.userHasScopes(user, scopes, siteName);
    }),
  };
});

import { withAppSystemContext } from '../../src/backend/context.server.js';

function getArgs(path = '/app/system/users') {
  return argsFor('GET', path);
}

async function refusal(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  expect(thrown, 'expected a thrown Response').toBeInstanceOf(Response);
  const response = thrown as Response;
  return { status: response.status, location: response.headers.get('Location') };
}

beforeEach(() => {
  state.user = undefined;
  state.refused = undefined;
  state.userHasScopesCalls = [];
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('withAppSystemContext: the admin gate, then the screen scope', () => {
  test('a system admin passes with the screen scope, through the bypass', async () => {
    state.user = users.systemAdmin();
    const ctx = await withAppSystemContext(getArgs(), [system.users.read]);
    expect(ctx.user.id).toBe((state.user as FixtureUser).id);
    expect(state.userHasScopesCalls).toContainEqual([system.users.read]);
  });

  test('a system admin passes with no screen scope (an action that checks each intent itself)', async () => {
    state.user = users.systemAdmin();
    const ctx = await withAppSystemContext(argsFor('POST', '/app/system/users'), []);
    expect(ctx.user.id).toBe((state.user as FixtureUser).id);
  });

  test('the screen scope refused is a 403', async () => {
    state.user = users.systemAdmin();
    state.refused = system.users.read;
    expect(await refusal(withAppSystemContext(getArgs(), [system.users.read]))).toMatchObject({
      status: 403,
    });
  });

  test('the screen scope refused redirects when the caller asks for a redirect', async () => {
    state.user = users.systemAdmin();
    state.refused = system.users.read;
    expect(
      await refusal(withAppSystemContext(getArgs(), [system.users.read], { redirectTo: '/app' })),
    ).toEqual({ status: 302, location: '/app' });
  });

  test.each([
    ['a plain user', () => users.user()],
    ['a platform admin', () => users.platformAdmin()],
    [
      'an ADMIN whose row holds every system scope but system:admin',
      () =>
        makeUser({
          system_role: SystemRole.ADMIN,
          system_scopes: [system.users.read, system.users.manage, app.editor.feature],
        }),
    ],
  ])('%s is refused by the admin gate: 403, or the redirect asked for', async (_label, make) => {
    state.user = make();
    expect(await refusal(withAppSystemContext(getArgs(), [system.users.read]))).toMatchObject({
      status: 403,
    });
    expect(
      await refusal(withAppSystemContext(getArgs(), [system.users.read], { redirectTo: '/app' })),
    ).toEqual({ status: 302, location: '/app' });
  });

  test('no user is sent to /login, as by every app wrapper', async () => {
    expect(await refusal(withAppSystemContext(getArgs(), [system.users.read]))).toMatchObject({
      status: 302,
      location: '/login',
    });
  });
});
