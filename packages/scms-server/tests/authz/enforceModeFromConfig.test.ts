/* eslint-disable import/no-extraneous-dependencies */
/**
 * The scope helpers' modes come from the config the process loaded (`getConfig`), the same in
 * every process and on its first request, never from what the last request noted. That includes
 * a process that has not served a `withContext` request, such as one whose first request is
 * `/v1/etl/register-work` (`authorizeEtlSite` builds its own Context).
 *
 * `@app-config/config` is mocked, so the real `getConfig` loads `state.fullConfig`; each test starts
 * from a fresh module graph (a new process).
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { site as siteScopes } from '@curvenote/scms-core/server';

const state = vi.hoisted(() => ({
  fullConfig: {} as Record<string, unknown>,
  users: new Map<string, any>(),
}));

vi.mock('@app-config/config', () => ({
  loadValidatedConfig: vi.fn(async () => ({ fullConfig: state.fullConfig, environment: 'test' })),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/backend/jwt.context.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  decodeTokenPayload: vi.fn(() => ({ iss: 'https://scms.test/v1/tokens/session' })),
}));
vi.mock('../../src/backend/loaders/tokens/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  validateSessionJWT: vi.fn((_ctx: unknown, token: string) => ({ userId: token })),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const user = state.users.get(where.id);
        if (!user) return null;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { system_scopes, ...row } = user;
        return structuredClone(row);
      }),
    },
    systemRoleScope: { findUnique: vi.fn(async () => null) },
    site: {
      findUnique: vi.fn(async ({ where }: { where: { name: string } }) =>
        where.name === 'etl-site' ? { id: 'site-etl', name: 'etl-site', external: false } : null,
      ),
    },
  })),
}));

const ALL_SCOPES = { work: 'scopes', site: 'scopes', general: 'scopes' };
const ALL_BYPASS = { work: 'bypass', site: 'bypass', general: 'bypass' };

/** A new process: a fresh module graph with this config to load. */
async function freshProcess(authzEnforce: Record<string, string>) {
  state.fullConfig = { api: { authzEnforce }, app: {} };
  vi.resetModules();
  const testing = await import('../../src/testing/index.js');
  return {
    ...(await import('../../src/app-config.server.js')),
    ...(await import('../../src/backend/scopes.helpers.server.js')),
    ...(await import('../../src/backend/authz/shadow.server.js')),
    ...(await import('../../src/backend/etl/auth.server.js')),
    testing,
  };
}

beforeEach(() => {
  state.users.clear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('the modes come from the loaded config', () => {
  test('a helper called before any withContext follows the loaded config', async () => {
    const p = await freshProcess(ALL_SCOPES);
    await p.getConfig();
    // no withContext, no noted request: the config alone decides
    expect(p.authzEnforceMode('general')).toBe('scopes');
    expect(p.authzEnforceMode('site')).toBe('scopes');
    expect(p.authzEnforceMode('work')).toBe('scopes');
    // a system admin holds no app:test:not-held: scopes says no, where the bypass said yes
    expect(p.userHasScope(p.testing.users.systemAdmin(), 'app:test:not-held')).toBe(false);
  });

  test("a request's config never changes the modes the loaded config set", async () => {
    const p = await freshProcess(ALL_SCOPES);
    await p.getConfig();
    p.noteAuthzRequest(
      p.testing.users.user(),
      new Request(`${p.testing.TEST_IDS.origin}/`),
      p.testing.testConfig({ api: { authzEnforce: ALL_BYPASS } } as never),
    );
    expect(p.authzEnforceMode('general')).toBe('scopes');
    expect(p.authzEnforceMode('site')).toBe('scopes');
  });

  test("in scopes mode the ETL route's first request gets the scopes answer", async () => {
    const p = await freshProcess(ALL_SCOPES);
    // a custom role holding both scopes raw: refused in bypass (userHasSiteScope reads no custom
    // role), allowed in scopes (an all grant)
    const custom = p.testing.users.customRole([
      siteScopes.submissions.create,
      siteScopes.publishing,
    ]);
    state.users.set(custom.id, custom);
    const request = new Request('https://scms.test/v1/etl/register-work', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custom.id}` },
    });
    const thrown = await p.testing.caught(() => p.authorizeEtlSite(request, 'etl-site'));
    expect(thrown).toBeUndefined();
  });

  test("in bypass mode the ETL route's first request gets the bypass answer", async () => {
    const p = await freshProcess(ALL_BYPASS);
    const custom = p.testing.users.customRole([
      siteScopes.submissions.create,
      siteScopes.publishing,
    ]);
    state.users.set(custom.id, custom);
    const request = new Request('https://scms.test/v1/etl/register-work', {
      method: 'POST',
      headers: { Authorization: `Bearer ${custom.id}` },
    });
    const thrown = (await p.testing.caught(() => p.authorizeEtlSite(request, 'etl-site'))) as
      Response | undefined;
    expect(thrown?.status).toBe(401);
  });
});
