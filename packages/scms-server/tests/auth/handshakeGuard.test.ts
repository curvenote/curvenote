/* eslint-disable import/no-extraneous-dependencies */
/**
 * Unit tests for `S/handshake-guard.server.ts`.
 *
 * Handshake contexts here come from the real `withContext` verifying a real signed token
 * (`@curvenote/scms-server/testing`); nothing sets `$verifiedHandshakeToken` by hand.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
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

import { Context, withContext } from '../../src/backend/context.server.js';
import {
  assertHandshakeBoundToJob,
  assertHandshakeForJobId,
  handshakeRouteGuardMode,
  isJobHandshakeClaims,
  refuseHandshakeGuardViolation,
  reportHandshakeGuardViolation,
} from '../../src/backend/handshake-guard.server.js';
import type { SignHandshakeTokenClaims } from '../../src/backend/sign.handshake.server.js';

const MODES: HandshakeRouteGuardMode[] = ['off', 'log', 'enforce'];
const GUARD_TAG = '[handshake-route-guard]';
const exp = () => Math.floor(Date.now() / 1000) + 3600;

let warnSpy: ReturnType<typeof vi.spyOn>;

function guardWarnings() {
  return warnSpy.mock.calls.filter((call) => call[0] === GUARD_TAG);
}

function expect401(thrown: unknown) {
  expect(thrown, 'expected a thrown 401 Response').toBeInstanceOf(Response);
  expect((thrown as Response).status).toBe(401);
}

/** A context holding a verified CONVERTER_TASK handshake for job-1, built by the real withContext. */
async function handshakeCtx(mode: HandshakeRouteGuardMode) {
  state.config = testConfig({ api: { handshakeRouteGuard: mode } });
  const token = legacy.jobToken('job-1', 'CONVERTER_TASK');
  const ctx = await withContext(
    argsFor('PATCH', '/v1/jobs/job-1', { authorization: `Bearer ${token}` }),
    { allowJobHandshake: true },
  );
  expect(ctx.authorized.handshake).toBe(true);
  warnSpy.mockClear();
  return ctx;
}

beforeEach(() => {
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id === TEST_IDS.serviceAccount ? users.serviceAccount() : null,
  );
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe('handshakeRouteGuardMode', () => {
  test.each(MODES)('reads %s', (mode) => {
    expect(handshakeRouteGuardMode({ api: { handshakeRouteGuard: mode } })).toBe(mode);
  });

  test('undefined means log', () => {
    expect(handshakeRouteGuardMode({ api: {} })).toBe('log');
    expect(handshakeRouteGuardMode({})).toBe('log');
    expect(handshakeRouteGuardMode({ api: { handshakeRouteGuard: undefined } })).toBe('log');
  });

  test("'bogus' means log", () => {
    expect(handshakeRouteGuardMode({ api: { handshakeRouteGuard: 'bogus' } })).toBe('log');
  });
});

describe('isJobHandshakeClaims', () => {
  const base = { iss: TEST_SECRETS.handshakeIssuer, exp: exp() };

  test('job token claims are a job handshake', () => {
    expect(isJobHandshakeClaims({ ...base, aud: 'CONVERTER_TASK', jobId: 'job-1' })).toBe(true);
  });

  test('no aud is not a job handshake', () => {
    expect(isJobHandshakeClaims({ ...base, jobId: 'job-1' })).toBe(false);
  });

  test('no jobId is not a job handshake', () => {
    expect(isJobHandshakeClaims({ ...base, aud: 'CONVERTER_TASK' })).toBe(false);
  });

  test('empty jobId is not a job handshake', () => {
    expect(isJobHandshakeClaims({ ...base, aud: 'CONVERTER_TASK', jobId: '' })).toBe(false);
  });

  test('no exp is not a job handshake', () => {
    const claims = { iss: TEST_SECRETS.handshakeIssuer, aud: 'CONVERTER_TASK', jobId: 'job-1' };
    expect(isJobHandshakeClaims(claims as unknown as SignHandshakeTokenClaims)).toBe(false);
  });

  test('non-numeric exp is not a job handshake', () => {
    const claims = { ...base, aud: 'CONVERTER_TASK', jobId: 'job-1', exp: String(exp()) };
    expect(isJobHandshakeClaims(claims as unknown as SignHandshakeTokenClaims)).toBe(false);
  });

  test('endpoint_scope + aud + jobId is not a job handshake', () => {
    expect(
      isJobHandshakeClaims({
        ...base,
        aud: 'CONVERTER_TASK',
        jobId: 'job-1',
        endpoint_scope: 'POST:/v1/loopback',
      }),
    ).toBe(false);
  });
});

describe('reportHandshakeGuardViolation', () => {
  const token = legacy.jobToken('job-1', 'CONVERTER_TASK');

  function plainCtx(mode: HandshakeRouteGuardMode) {
    const request = new Request('https://scms.test/v1/my/user?api_key=secret-query-value', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    return new Context(
      testConfig({ api: { handshakeRouteGuard: mode } }),
      {} as any,
      {} as any,
      request,
    );
  }

  test('log writes one console.warn with the pathname and job type, and no token, Bearer or query string', () => {
    const ctx = plainCtx('log');
    reportHandshakeGuardViolation(ctx, 'route_not_opted_in', {
      jobType: 'CONVERTER_TASK',
      jobId: 'job-1',
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const [tag, detail] = warnSpy.mock.calls[0];
    expect(tag).toBe(GUARD_TAG);
    expect(detail).toMatchObject({
      mode: 'log',
      violation: 'route_not_opted_in',
      method: 'GET',
      path: '/v1/my/user',
      job_type: 'CONVERTER_TASK',
      job_id: 'job-1',
    });

    const line = serializeArgs(warnSpy.mock.calls[0]);
    expect(line).toContain('/v1/my/user');
    expect(line).toContain('CONVERTER_TASK');
    expect(line).not.toContain(token);
    expect(line).not.toContain('Bearer');
    expect(line).not.toContain('secret-query-value');
    expect(line).not.toContain('api_key');
  });

  test('enforce logs the same object with mode enforce, then throws a 401 Response', async () => {
    const ctx = plainCtx('enforce');
    const thrown = await caught(() =>
      reportHandshakeGuardViolation(ctx, 'route_not_opted_in', {
        jobType: 'CONVERTER_TASK',
        jobId: 'job-1',
      }),
    );
    expect401(thrown);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const [tag, detail] = warnSpy.mock.calls[0];
    expect(tag).toBe(GUARD_TAG);
    expect(detail).toMatchObject({
      mode: 'enforce',
      violation: 'route_not_opted_in',
      method: 'GET',
      path: '/v1/my/user',
      job_type: 'CONVERTER_TASK',
      job_id: 'job-1',
    });
    const line = serializeArgs(warnSpy.mock.calls[0]);
    expect(line).not.toContain(token);
    expect(line).not.toContain('Bearer');
    expect(line).not.toContain('secret-query-value');
    expect(line).not.toContain('api_key');
  });

  test('off writes nothing and does not throw', () => {
    const ctx = plainCtx('off');
    expect(() =>
      reportHandshakeGuardViolation(ctx, 'route_not_opted_in', {
        jobType: 'CONVERTER_TASK',
        jobId: 'job-1',
      }),
    ).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe('refuseHandshakeGuardViolation', () => {
  const token = legacy.jobToken('job-1', 'CONVERTER_TASK');

  test.each(MODES)(
    'logs the violation with the current mode and throws a 401 Response (mode: %s)',
    async (mode) => {
      const request = new Request('https://scms.test/v1/my/user?api_key=secret-query-value', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const ctx = new Context(
        testConfig({ api: { handshakeRouteGuard: mode } }),
        {} as any,
        {} as any,
        request,
      );
      const thrown = await caught(() =>
        refuseHandshakeGuardViolation(ctx, 'claims_shape', { jobType: 'scms-preview' }),
      );
      expect401(thrown);

      const lines = guardWarnings();
      expect(lines).toHaveLength(1);
      expect(lines[0][1]).toMatchObject({
        mode,
        violation: 'claims_shape',
        method: 'GET',
        path: '/v1/my/user',
        job_type: 'scms-preview',
      });
      const line = serializeArgs(lines[0]);
      expect(line).not.toContain(token);
      expect(line).not.toContain('Bearer');
      expect(line).not.toContain('secret-query-value');
    },
  );
});

describe('assertHandshakeForJobId', () => {
  test.each(MODES)('another job id is refused with 401 (mode: %s)', async (mode) => {
    const ctx = await handshakeCtx(mode);
    expect401(await caught(() => assertHandshakeForJobId(ctx, 'job-2')));
  });

  test.each(MODES)('its own job id is allowed (mode: %s)', async (mode) => {
    const ctx = await handshakeCtx(mode);
    expect(() => assertHandshakeForJobId(ctx, 'job-1')).not.toThrow();
    expect(guardWarnings()).toHaveLength(0);
  });

  test.each(MODES)('non-handshake ctx is a no-op (mode: %s)', async (mode) => {
    state.config = testConfig({ api: { handshakeRouteGuard: mode } });
    const ctx = await withContext(argsFor('PATCH', '/v1/jobs/job-1'));
    expect(() => assertHandshakeForJobId(ctx, 'job-2')).not.toThrow();
  });
});

describe('assertHandshakeBoundToJob', () => {
  test.each(MODES)('other jobId is refused with 401 (mode: %s)', async (mode) => {
    const ctx = await handshakeCtx(mode);
    const thrown = await caught(() =>
      assertHandshakeBoundToJob(ctx, { id: 'job-2', job_type: 'CONVERTER_TASK' }),
    );
    expect401(thrown);
  });

  test('aud != job_type is logged and refused with 401 under enforce', async () => {
    const ctx = await handshakeCtx('enforce');
    const thrown = await caught(() =>
      assertHandshakeBoundToJob(ctx, { id: 'job-1', job_type: 'CHECK' }),
    );
    expect401(thrown);
    const lines = guardWarnings();
    expect(lines).toHaveLength(1);
    expect(lines[0][1]).toMatchObject({
      mode: 'enforce',
      violation: 'audience_mismatch',
      job_type: 'CONVERTER_TASK',
      job_id: 'job-1',
      expected_job_type: 'CHECK',
    });
  });

  test('aud != job_type is logged under log, and allowed', async () => {
    const ctx = await handshakeCtx('log');
    expect(() => assertHandshakeBoundToJob(ctx, { id: 'job-1', job_type: 'CHECK' })).not.toThrow();
    const lines = guardWarnings();
    expect(lines).toHaveLength(1);
    expect(lines[0][1]).toMatchObject({
      violation: 'audience_mismatch',
      job_type: 'CONVERTER_TASK',
      job_id: 'job-1',
      expected_job_type: 'CHECK',
    });
  });

  test('aud != job_type is silent under off', async () => {
    const ctx = await handshakeCtx('off');
    expect(() => assertHandshakeBoundToJob(ctx, { id: 'job-1', job_type: 'CHECK' })).not.toThrow();
    expect(guardWarnings()).toHaveLength(0);
  });

  test.each(MODES)('matching job id and type is allowed (mode: %s)', async (mode) => {
    const ctx = await handshakeCtx(mode);
    expect(() =>
      assertHandshakeBoundToJob(ctx, { id: 'job-1', job_type: 'CONVERTER_TASK' }),
    ).not.toThrow();
    expect(guardWarnings()).toHaveLength(0);
  });

  test.each(MODES)('non-handshake ctx is a no-op (mode: %s)', async (mode) => {
    state.config = testConfig({ api: { handshakeRouteGuard: mode } });
    const ctx = await withContext(argsFor('PATCH', '/v1/jobs/job-1'));
    expect(ctx.authorized.handshake).toBe(false);
    expect(() => assertHandshakeBoundToJob(ctx, { id: 'job-2', job_type: 'CHECK' })).not.toThrow();
    expect(guardWarnings()).toHaveLength(0);
  });
});
