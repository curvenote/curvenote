/* eslint-disable import/no-extraneous-dependencies */
/**
 * The shadow through the real `withContext`. A system admin signs in with a real user
 * session token; `Context`'s user setter notes the request, so the record carries the route, and
 * the wrapper still lets the admin through (the legacy answer).
 *
 * Only the config, session store and database are mocked, as in withContextHandshake.test.ts.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { app } from '@curvenote/scms-core/server';
import { argsFor, testConfig, userToken, users } from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  userFindUnique: vi.fn(),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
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
  getPrismaClient: vi.fn(async () => ({ user: { findUnique: state.userFindUnique } })),
}));
vi.mock('../../src/backend/roles.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    // An ADMIN row holding only [system:admin], so an admin passes only through the bypass and the
    // shadow has a record to name the route with. (The code default holds the explicit list, which
    // agrees with the bypass.)
    getSystemRoleScopeConfig: vi.fn(async (role: string) => ({
      role,
      scopes: role === 'ADMIN' ? ['system:admin'] : actual.getDefaultSystemRoleScopes(role),
      date_created: null,
      date_modified: null,
    })),
  };
});

import { withAppScopedContext, withContext } from '../../src/backend/context.server.js';
import { getSystemRoleScopeConfig } from '../../src/backend/roles.server.js';
import {
  currentAnonScopes,
  resetAnonScopesCache,
} from '../../src/backend/authz/anonScopes.server.js';
import { userHasScope } from '../../src/backend/scopes.helpers.server.js';
import { noteLoadedAuthzConfig } from '../../src/backend/authz/loadedConfig.server.js';
import {
  authzEnforceMode,
  isAuthzShadowOn,
  setAuthzShadowSink,
  shadowCheck,
  type AuthzShadowRecord,
} from '../../src/backend/authz/shadow.server.js';

let records: AuthzShadowRecord[] = [];
const admin = users.systemAdmin();

beforeEach(() => {
  records = [];
  resetAnonScopesCache();
  vi.mocked(getSystemRoleScopeConfig).mockClear();
  setAuthzShadowSink((record) => records.push(record));
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => {
    if (where.id !== admin.id) return null;
    // As the database holds it: getUserById adds system_scopes from the SystemRoleScope config.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { system_scopes, ...row } = admin;
    return structuredClone(row);
  });
  for (const level of ['warn', 'log', 'error', 'info'] as const) {
    vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  setAuthzShadowSink(null);
  noteLoadedAuthzConfig(null);
  vi.restoreAllMocks();
});

describe('withContext with the shadow on', () => {
  test('withAppScopedContext(GET /app/works, [app:works:feature]) lets a system admin through and records admin_bypass on /app/works', async () => {
    state.config = testConfig({ api: { authzShadow: 'log' } });
    const args = argsFor('GET', '/app/works', { authorization: `Bearer ${userToken(admin)}` });
    const ctx = await withAppScopedContext(args, [app.works.feature]);
    expect(ctx.user.id).toBe(admin.id);
    const record = records.find(
      (r) => r.helper === 'userHasScope' && r.scope === app.works.feature,
    );
    expect(record).toMatchObject({
      route: { method: 'GET', path: '/app/works' },
      principal: 'user',
      user_id: admin.id,
      system_role: 'ADMIN',
      legacy: true,
      authorize: false,
      reason: 'admin_bypass',
    });
  });

  test('the record names the route pattern React Router matched, not the path', async () => {
    state.config = testConfig({ api: { authzShadow: 'log' } });
    const args = argsFor('GET', '/app/works/abc123def456ghi789', {
      authorization: `Bearer ${userToken(admin)}`,
      pattern: '/app/works/:workId',
    });
    await withAppScopedContext(args, [app.works.feature]);
    const record = records.find((r) => r.scope === app.works.feature);
    expect(record?.route).toEqual({ method: 'GET', path: '/app/works/:workId' });
  });

  test('with the shadow off the same request records nothing', async () => {
    state.config = testConfig({ api: { authzShadow: 'off' } });
    const args = argsFor('GET', '/app/works', { authorization: `Bearer ${userToken(admin)}` });
    const ctx = await withAppScopedContext(args, [app.works.feature]);
    expect(ctx.user.id).toBe(admin.id);
    expect(records).toEqual([]);
  });

  // The anonymous principal's scopes are read for a request with no user.
  test('an anonymous request primes the ANON scopes when the shadow logs', async () => {
    state.config = testConfig({ api: { authzShadow: 'log' } });
    vi.mocked(getSystemRoleScopeConfig).mockImplementationOnce(async (role) => ({
      role,
      scopes: ['app:analytics:track'],
      date_created: null,
      date_modified: null,
    }));
    const ctx = await withContext(argsFor('GET', '/v1/sites/science/works'));
    expect(ctx.user).toBeUndefined();
    expect(getSystemRoleScopeConfig).toHaveBeenCalledWith('ANON');
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
  });

  test('an anonymous request is noted by its request object, with the route pattern', async () => {
    state.config = testConfig({ api: { authzShadow: 'log' } });
    vi.mocked(getSystemRoleScopeConfig).mockImplementationOnce(async (role) => ({
      role,
      scopes: ['app:analytics:track'],
      date_created: null,
      date_modified: null,
    }));
    const ctx = await withContext(
      argsFor('GET', '/v1/sites/science/works', { pattern: '/v1/sites/:siteName/works' }),
    );
    expect(isAuthzShadowOn(undefined, ctx.request)).toBe(true);
    expect(isAuthzShadowOn(undefined, new Request('https://scms.test/'))).toBe(false);
    expect(isAuthzShadowOn(undefined)).toBe(false);
    shadowCheck(
      'test',
      undefined,
      () => ({ scope: 'app:analytics:track', resource: { kind: 'platform' } }),
      false,
      { request: ctx.request },
    );
    expect(records).toEqual([
      expect.objectContaining({
        route: { method: 'GET', path: '/v1/sites/:siteName/works' },
        principal: 'anonymous',
        reason: 'anon_role_grant',
      }),
    ]);
  });

  test('with the shadow off an anonymous request reads nothing', async () => {
    state.config = testConfig({ api: { authzShadow: 'off' } });
    const ctx = await withContext(argsFor('GET', '/v1/sites/science/works'));
    expect(getSystemRoleScopeConfig).not.toHaveBeenCalled();
    expect(isAuthzShadowOn(undefined, ctx.request)).toBe(false);
  });

  // A helper in scopes mode answers a request with no user from the ANON scopes too.
  // the modes are the loaded config's (getConfig notes it), never the request's.
  test('with the shadow off an anonymous request primes the ANON scopes when a helper enforces scopes', async () => {
    state.config = testConfig({
      api: { authzShadow: 'off', authzEnforce: { site: 'scopes' } },
    } as never);
    noteLoadedAuthzConfig(state.config);
    vi.mocked(getSystemRoleScopeConfig).mockImplementationOnce(async (role) => ({
      role,
      scopes: ['app:analytics:track'],
      date_created: null,
      date_modified: null,
    }));
    const ctx = await withContext(argsFor('GET', '/v1/sites/science/works'));
    expect(ctx.user).toBeUndefined();
    expect(getSystemRoleScopeConfig).toHaveBeenCalledWith('ANON');
    expect(currentAnonScopes()).toEqual(['app:analytics:track']);
    expect(authzEnforceMode('site')).toBe('scopes');
    expect(userHasScope(undefined, 'app:analytics:track')).toBe(false); // general: bypass
  });

  test("a request's config does not change the modes the loaded config set", async () => {
    noteLoadedAuthzConfig(
      testConfig({ api: { authzShadow: 'off', authzEnforce: { general: 'scopes' } } } as never),
    );
    vi.mocked(getSystemRoleScopeConfig).mockImplementationOnce(async (role) => ({
      role,
      scopes: ['app:analytics:track'],
      date_created: null,
      date_modified: null,
    }));
    // the request's config names no mode: the loaded config's still stand
    state.config = testConfig({ api: { authzShadow: 'off' } });
    await withContext(argsFor('GET', '/v1/sites/science/works'));
    expect(authzEnforceMode('general')).toBe('scopes');
    // The ANON row's scopes answer an anonymous check in scopes mode
    expect(userHasScope(undefined, 'app:analytics:track')).toBe(true);
    noteLoadedAuthzConfig(testConfig({ api: { authzShadow: 'off' } }));
    expect(authzEnforceMode('general')).toBe('bypass');
    expect(userHasScope(undefined, 'app:analytics:track')).toBe(false);
  });

  test('a signed-in request does not read the ANON row', async () => {
    state.config = testConfig({ api: { authzShadow: 'log' } });
    const args = argsFor('GET', '/app/works', { authorization: `Bearer ${userToken(admin)}` });
    await withAppScopedContext(args, [app.works.feature]);
    expect(getSystemRoleScopeConfig).not.toHaveBeenCalledWith('ANON');
  });
});
