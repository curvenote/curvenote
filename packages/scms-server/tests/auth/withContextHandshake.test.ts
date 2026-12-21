/* eslint-disable import/no-extraneous-dependencies */
/**
 * The real `withContext` and the wrappers built on it, given real signed tokens. Under `enforce`
 * a job handshake is accepted only on a route that opts in, and a cron token never passes as a
 * job handshake.
 *
 * Every handshake here is a token from `@curvenote/scms-server/testing` verified by the real
 * code; nothing sets `$verifiedHandshakeToken` or `$handshakeClaims` by hand. Only the config,
 * session store, database and the site/submission/work loaders are mocked.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { app, site } from '@curvenote/scms-core/server';
import {
  argsFor,
  caught,
  legacy,
  serializeArgs,
  testConfig,
  users,
  TEST_IDS,
  TEST_SECRETS,
} from '../../src/testing/index.js';
import type { HandshakeRouteGuardMode } from '../../src/backend/handshake-guard.server.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  userFindUnique: vi.fn(),
  dbGetSite: vi.fn(),
  dbGetSubmission: vi.fn(),
  dbGetWork: vi.fn(),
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
  getPrismaClient: vi.fn(async () => ({
    user: { findUnique: state.userFindUnique },
    job: { findUnique: vi.fn(async () => null) },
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
vi.mock('../../src/backend/loaders/sites/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSite: (...args: unknown[]) => state.dbGetSite(...args),
}));
vi.mock('../../src/backend/loaders/sites/submissions/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetSubmission: (...args: unknown[]) => state.dbGetSubmission(...args),
}));
vi.mock('../../src/backend/loaders/works/get.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  dbGetWork: (...args: unknown[]) => state.dbGetWork(...args),
}));

import {
  withAPISecureContext,
  withAppAdminContext,
  withAppContext,
  withAppScopedContext,
  withContext,
} from '../../src/backend/context.server.js';
import {
  createPreviewToken,
  createWorkVersionPreviewToken,
} from '../../src/backend/sign.previews.server.js';
import { withSecureSiteContext } from '../../src/backend/context.site.secure.server.js';
import { withAPISiteContext } from '../../src/backend/context.site.server.js';
import { withAPISubmissionContext } from '../../src/backend/context.submission.server.js';

const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];
const GUARD_TAG = '[handshake-route-guard]';
const OPT_IN = { allowJobHandshake: true };

const siteRow = {
  id: 'site-1',
  name: 'test-site',
  private: true,
  restricted: true,
  metadata: { title: 'Test Site' },
};
const submissionRow = { id: 'sub-1', site_id: 'site-1', work_id: 'work-1', versions: [] };
const workRow = { id: 'work-1', versions: [] };

const consoleSpies: Record<
  'warn' | 'log' | 'error' | 'info',
  ReturnType<typeof vi.spyOn>
> = {} as any;

function guardWarnings() {
  return consoleSpies.warn.mock.calls.filter((call) => call[0] === GUARD_TAG);
}

function allConsoleLines() {
  return Object.values(consoleSpies).flatMap((spy) => spy.mock.calls.map(serializeArgs));
}

function useMode(mode: HandshakeRouteGuardMode) {
  state.config = testConfig({ api: { handshakeRouteGuard: mode } });
}

function bearer(token: string) {
  return `Bearer ${token}`;
}

function serviceAccountLoaded() {
  return state.userFindUnique.mock.calls.some(
    ([query]) => (query as { where?: { id?: string } })?.where?.id === TEST_IDS.serviceAccount,
  );
}

async function expect401(promise: Promise<unknown>) {
  const thrown = await caught(() => promise);
  expect(thrown, 'expected the request to be refused with a thrown 401 Response').toBeInstanceOf(
    Response,
  );
  expect((thrown as Response).status).toBe(401);
}

const converterToken = () => legacy.jobToken('job-1', 'CONVERTER_TASK');

beforeEach(() => {
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === TEST_IDS.serviceAccount ? users.serviceAccount() : null,
  );
  state.dbGetSite.mockReset().mockResolvedValue(siteRow);
  state.dbGetSubmission.mockReset().mockResolvedValue(submissionRow);
  state.dbGetWork.mockReset().mockResolvedValue(workRow);
  for (const level of ['warn', 'log', 'error', 'info'] as const) {
    consoleSpies[level] = vi.spyOn(console, level).mockImplementation(() => undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a job handshake is refused on routes that have not opted in (enforce)', () => {
  test('job handshake cannot reach withAppScopedContext (POST /app/settings/tokens)', async () => {
    useMode('enforce');
    const args = argsFor('POST', '/app/settings/tokens', {
      authorization: bearer(converterToken()),
    });
    await expect401(withAppScopedContext(args, [app.settings.tokens.manage]));
    expect(serviceAccountLoaded(), 'service account must not be loaded for a refused token').toBe(
      false,
    );
  });

  test('under off, withAppScopedContext accepts a job handshake', async () => {
    useMode('off');
    const args = argsFor('POST', '/app/settings/tokens', {
      authorization: bearer(converterToken()),
    });
    const ctx = await withAppScopedContext(args, [app.settings.tokens.manage]);
    expect(ctx.user.id).toBe(TEST_IDS.serviceAccount);
    expect(guardWarnings()).toHaveLength(0);
  });

  test('job handshake cannot reach withAppAdminContext (GET /app/system/users)', async () => {
    useMode('enforce');
    const args = argsFor('GET', '/app/system/users', { authorization: bearer(converterToken()) });
    await expect401(withAppAdminContext(args));
  });

  test('withContext without opt-in refuses a job handshake (GET /v1/my/user)', async () => {
    useMode('enforce');
    const args = argsFor('GET', '/v1/my/user', { authorization: bearer(converterToken()) });
    await expect401(withContext(args));
    expect(serviceAccountLoaded()).toBe(false);
  });

  test('withAPISecureContext without opt-in refuses a job handshake (GET /v1/my/user)', async () => {
    useMode('enforce');
    const args = argsFor('GET', '/v1/my/user', { authorization: bearer(converterToken()) });
    await expect401(withAPISecureContext(args));
  });

  test('withSecureSiteContext refuses a job handshake (POST /v1/sites/:s/submissions, POST /v1/sites/:s/sign)', async () => {
    useMode('enforce');
    for (const path of ['/v1/sites/test-site/submissions', '/v1/sites/test-site/sign']) {
      const args = argsFor('POST', path, {
        authorization: bearer(converterToken()),
        params: { siteName: 'test-site' },
      });
      await expect401(withSecureSiteContext(args));
    }
  });

  test('withAPISiteContext refuses a job handshake (PATCH /v1/sites/:s)', async () => {
    useMode('enforce');
    const args = argsFor('PATCH', '/v1/sites/test-site', {
      authorization: bearer(converterToken()),
      params: { siteName: 'test-site' },
    });
    await expect401(withAPISiteContext(args, [site.update]));
  });
});

describe('routes that opt in still accept a job handshake (enforce)', () => {
  test('opted-in withContext accepts a job handshake; claims come from the verified token', async () => {
    useMode('enforce');
    const args = argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(converterToken()) });
    const ctx = await withContext(args, OPT_IN);
    expect(ctx.authorized.handshake).toBe(true);
    expect(ctx.claims.handshake?.jobId).toBe('job-1');
    expect(ctx.claims.handshake?.audience).toBe('CONVERTER_TASK');
    expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
    expect(guardWarnings()).toHaveLength(0);
  });

  test('opted-in withAPISecureContext accepts a job handshake', async () => {
    useMode('enforce');
    const args = argsFor('POST', '/v1/uploads/stage', { authorization: bearer(converterToken()) });
    const ctx = await withAPISecureContext(args, OPT_IN);
    expect(ctx.authorized.handshake).toBe(true);
    expect(ctx.user.id).toBe(TEST_IDS.serviceAccount);
  });

  test('withAPISubmissionContext allowHandshake accepts a job handshake', async () => {
    useMode('enforce');
    const args = argsFor('PUT', '/v1/sites/test-site/submissions/sub-1/status', {
      authorization: bearer(legacy.jobToken('job-pmc', 'PMC_DEPOSIT_FTP')),
      params: { siteName: 'test-site', submissionId: 'sub-1' },
    });
    const ctx = await withAPISubmissionContext(args, [site.submissions.update], {
      allowHandshake: true,
    });
    expect(ctx.authorized.handshake).toBe(true);
    expect(ctx.claims.handshake?.jobId).toBe('job-pmc');
    expect(ctx.submission.id).toBe('sub-1');
  });
});

describe('cron and malformed handshakes', () => {
  test.each(MODES)(
    'scoped cron token is refused by withContext on any route (mode: %s)',
    async (mode) => {
      useMode(mode);
      const token = legacy.cronToken('POST:/v1/loopback');
      await expect401(withContext(argsFor('GET', '/v1/my/user', { authorization: bearer(token) })));
      await expect401(
        withContext(argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(token) }), OPT_IN),
      );
      expect(serviceAccountLoaded()).toBe(false);
    },
  );

  test.each(MODES)(
    'crafted token with endpoint_scope plus aud and jobId is refused on an opted-in route (mode: %s)',
    async (mode) => {
      useMode(mode);
      const token = legacy.craftedToken({
        endpoint_scope: 'POST:/v1/loopback',
        aud: 'CONVERTER_TASK',
        jobId: 'job-1',
      });
      const args = argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(token) });
      await expect401(withContext(args, OPT_IN));
      expect(serviceAccountLoaded()).toBe(false);
    },
  );

  test.each(MODES)(
    'token without jobId is refused on an opted-in route, and logged (mode: %s)',
    async (mode) => {
      useMode(mode);
      const token = legacy.craftedToken({ aud: 'CONVERTER_TASK' });
      const args = argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(token) });
      await expect401(withContext(args, OPT_IN));
      expect(serviceAccountLoaded()).toBe(false);
      const lines = guardWarnings();
      expect(lines).toHaveLength(1);
      expect(lines[0][1]).toMatchObject({ mode, violation: 'claims_shape' });
    },
  );

  test.each(MODES)(
    'job-shaped token without exp is refused on PATCH /v1/jobs/:id and on the status route (mode: %s)',
    async (mode) => {
      useMode(mode);
      const noExp = legacy.craftedToken({ aud: 'CONVERTER_TASK', jobId: 'job-1', exp: undefined });
      await expect401(
        withContext(argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(noExp) }), OPT_IN),
      );
      const noExpPmc = legacy.craftedToken({
        aud: 'PMC_DEPOSIT_FTP',
        jobId: 'job-pmc',
        exp: undefined,
      });
      const statusArgs = argsFor('PUT', '/v1/sites/test-site/submissions/sub-1/status', {
        authorization: bearer(noExpPmc),
        params: { siteName: 'test-site', submissionId: 'sub-1' },
      });
      await expect401(
        withAPISubmissionContext(statusArgs, [site.submissions.update], { allowHandshake: true }),
      );
      expect(serviceAccountLoaded()).toBe(false);
      for (const line of guardWarnings()) {
        expect(line[1]).toMatchObject({ mode, violation: 'claims_shape' });
      }
      expect(guardWarnings()).toHaveLength(2);
    },
  );

  test.each(MODES)('expired job token is refused (mode: %s)', async (mode) => {
    useMode(mode);
    const token = legacy.jobToken('job-1', 'CONVERTER_TASK', {
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    await expect401(withContext(argsFor('GET', '/v1/my/user', { authorization: bearer(token) })));
    await expect401(
      withContext(argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(token) }), OPT_IN),
    );
  });

  test.each(MODES)('token signed with another secret is refused (mode: %s)', async (mode) => {
    useMode(mode);
    const token = legacy.jobToken('job-1', 'CONVERTER_TASK', { secret: TEST_SECRETS.otherSecret });
    await expect401(withContext(argsFor('GET', '/v1/my/user', { authorization: bearer(token) })));
    await expect401(
      withContext(argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(token) }), OPT_IN),
    );
  });
});

describe('log mode and other issuers', () => {
  test('log mode: non-opted-in route accepts as today and logs route and job type, never the token', async () => {
    useMode('log');
    const token = converterToken();
    const args = argsFor('GET', '/v1/my/user?api_key=secret-query-value', {
      authorization: bearer(token),
    });
    const ctx = await withAPISecureContext(args);
    expect(ctx.user.id).toBe(TEST_IDS.serviceAccount);

    const lines = guardWarnings();
    expect(lines, 'one [handshake-route-guard] warn line').toHaveLength(1);
    expect(lines[0][1]).toMatchObject({
      mode: 'log',
      violation: 'route_not_opted_in',
      method: 'GET',
      path: '/v1/my/user',
      job_type: 'CONVERTER_TASK',
    });
    const line = serializeArgs(lines[0]);
    expect(line).toContain('/v1/my/user');
    expect(line).toContain('CONVERTER_TASK');
    expect(line).not.toContain('Bearer');
    expect(line).not.toContain('secret-query-value');
    for (const written of allConsoleLines()) {
      expect(written).not.toContain(token);
    }
  });

  test('bearer token from another issuer is not inspected by the guard', async () => {
    useMode('enforce');
    const token = legacy.craftedToken(
      { iss: 'https://other.example/issuer', aud: 'https://other.example/', sub: 'someone' },
      { secret: TEST_SECRETS.otherSecret },
    );
    const ctx = await withContext(argsFor('GET', '/v1/my/user', { authorization: bearer(token) }));
    expect(ctx.authorized.handshake).toBe(false);
    expect(guardWarnings()).toHaveLength(0);
  });
});

describe('a refusal under enforce is logged', () => {
  test('enforce: a non-opted-in route logs the refusal with mode enforce, never the token, then 401', async () => {
    useMode('enforce');
    const token = converterToken();
    const args = argsFor('GET', '/v1/my/user?api_key=secret-query-value', {
      authorization: bearer(token),
    });
    await expect401(withAPISecureContext(args));

    const lines = guardWarnings();
    expect(lines, 'one [handshake-route-guard] warn line').toHaveLength(1);
    expect(lines[0][1]).toMatchObject({
      mode: 'enforce',
      violation: 'route_not_opted_in',
      method: 'GET',
      path: '/v1/my/user',
      job_type: 'CONVERTER_TASK',
      job_id: 'job-1',
    });
    const line = serializeArgs(lines[0]);
    expect(line).not.toContain('Bearer');
    expect(line).not.toContain('secret-query-value');
    for (const written of allConsoleLines()) {
      expect(written).not.toContain(token);
    }
  });
});

describe('withAppContext passes only noTokens to withContext', () => {
  test('an allowJobHandshake option given to withAppContext does not opt the route in (enforce)', async () => {
    useMode('enforce');
    const args = argsFor('GET', '/app/works', { authorization: bearer(converterToken()) });
    // not an object literal at the call, so no excess-property check: as a caller could pass it
    const smuggled = { redirect: false, allowJobHandshake: true };
    await expect401(withAppContext(args, smuggled));
    expect(serviceAccountLoaded()).toBe(false);
  });

  test('an allowJobHandshake option given to withAppAdminContext does not opt the route in (enforce)', async () => {
    useMode('enforce');
    const args = argsFor('GET', '/app/system/users', { authorization: bearer(converterToken()) });
    // not an object literal at the call, so no excess-property check: as a caller could pass it
    const smuggled = { redirect: false, allowJobHandshake: true };
    await expect401(withAppAdminContext(args, smuggled));
    expect(serviceAccountLoaded()).toBe(false);
  });

  test('noTokens still reaches withContext: the Authorization header is not inspected', async () => {
    useMode('log');
    const args = argsFor('GET', '/app/works', { authorization: bearer(converterToken()) });
    await expect401(withAppContext(args, { noTokens: true, redirect: false }));
    expect(guardWarnings(), 'the guard never saw the token').toHaveLength(0);
    expect(serviceAccountLoaded()).toBe(false);
  });
});

describe('finding: a preview token signed with the handshake issuer and secret is not a handshake', () => {
  /** As in platform/scms/.app-config.test.yml: preview and handshake share issuer and secret. */
  function useSharedKeys(mode: HandshakeRouteGuardMode) {
    useMode(mode);
    state.config.api.previewIssuer = TEST_SECRETS.handshakeIssuer;
    state.config.api.previewSigningSecret = TEST_SECRETS.handshakeSecret;
  }

  const previewTokens = () => ({
    submission: createPreviewToken(
      'sub-1',
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    ),
    workVersion: createWorkVersionPreviewToken(
      'wv-1',
      TEST_SECRETS.handshakeIssuer,
      TEST_SECRETS.handshakeSecret,
    ),
  });

  test.each(MODES)(
    'preview token as Authorization is refused with 401 by withContext (opted in and not) and withAppAdminContext, and never becomes the service account (mode: %s)',
    async (mode) => {
      useSharedKeys(mode);
      for (const [kind, token] of Object.entries(previewTokens())) {
        consoleSpies.warn.mockClear();
        const auth = { authorization: bearer(token) };
        await expect401(withContext(argsFor('GET', '/v1/my/user', auth)));
        await expect401(withContext(argsFor('PATCH', '/v1/jobs/job-1', auth), OPT_IN));
        await expect401(withAppAdminContext(argsFor('GET', '/app/system/users', auth)));
        expect(serviceAccountLoaded(), kind).toBe(false);

        const lines = guardWarnings();
        expect(lines, `${kind}: one claims_shape line per request`).toHaveLength(3);
        for (const line of lines) {
          expect(line[1]).toMatchObject({ mode, violation: 'claims_shape' });
        }
        for (const written of allConsoleLines()) {
          expect(written).not.toContain(token);
        }
      }
    },
  );

  test.each(MODES)(
    'the legitimate ?preview= query flow is untouched: verified as a preview, not a handshake, nothing logged (mode: %s)',
    async (mode) => {
      useSharedKeys(mode);
      for (const token of Object.values(previewTokens())) {
        consoleSpies.warn.mockClear();
        const args = argsFor('GET', `/v1/previews/sv-1?preview=${encodeURIComponent(token)}`);
        const ctx = await withContext(args);
        expect(ctx.authorized.preview).toBe(true);
        expect(ctx.authorized.handshake).toBe(false);
        expect(ctx.user).toBeUndefined();
        expect(guardWarnings()).toHaveLength(0);
      }
      expect(serviceAccountLoaded()).toBe(false);
    },
  );

  test.each(MODES)(
    'a job-shaped token is unaffected on an opted-in route (mode: %s)',
    async (mode) => {
      useSharedKeys(mode);
      const ctx = await withContext(
        argsFor('PATCH', '/v1/jobs/job-1', { authorization: bearer(converterToken()) }),
        OPT_IN,
      );
      expect(ctx.authorized.handshake).toBe(true);
      expect(ctx.user?.id).toBe(TEST_IDS.serviceAccount);
      expect(guardWarnings()).toHaveLength(0);
    },
  );
});
