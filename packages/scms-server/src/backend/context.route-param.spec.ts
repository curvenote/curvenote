/**
 * Route params holding control characters (e.g. `a%00b`) never reach the database: Postgres
 * rejects NUL bytes in text values, which used to surface as an unhandled 500 instead of the
 * route's not-found response. `withContext` — which every context helper funnels
 * through — answers 404 for any such param before auth or config runs, and the helpers still
 * answer with their own not-found behavior before any lookup runs.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { Context } from './context.server.js';
import { isSafeRouteParam } from '../utils.server.js';
// eslint-disable-next-line import/no-extraneous-dependencies
import { fakePrisma, makeUser, testConfig, userToken } from '../testing/index.js';

const withContext = vi.fn();
const dbGetSite = vi.fn();
const dbGetSubmission = vi.fn();
const dbGetWork = vi.fn();
const dbGetUserWorkRoles = vi.fn();
const state = vi.hoisted(() => ({ prisma: undefined as unknown }));

vi.mock('./context.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withContext: (...args: unknown[]) => withContext(...args),
    withAppContext: (...args: unknown[]) => withContext(...args),
  };
});

vi.mock('./prisma.server.js', () => ({
  getPrismaClient: async () => state.prisma,
}));

vi.mock('./loaders/sites/get.server.js', () => ({
  dbGetSite: (...args: unknown[]) => dbGetSite(...args),
  dbGetUserSiteRoles: vi.fn(async () => []),
}));

vi.mock('./loaders/sites/submissions/get.server.js', () => ({
  dbGetSubmission: (...args: unknown[]) => dbGetSubmission(...args),
  formatSubmissionDTO: vi.fn(),
}));

vi.mock('./loaders/works/get.server.js', () => ({
  dbGetWork: (...args: unknown[]) => dbGetWork(...args),
  dbGetUserWorkRoles: (...args: unknown[]) => dbGetUserWorkRoles(...args),
  formatWorkDTO: vi.fn(),
  getCanonicalOrLatestVersion: vi.fn(),
}));

vi.mock('./loaders/sites/submissions/versions/get.server.js', () => ({
  formatSubmissionVersionDTO: vi.fn(),
}));

const getConfig = vi.fn();
vi.mock('../app-config.server.js', () => ({
  getConfig: (...args: unknown[]) => getConfig(...args),
}));

import { withSecureWorkContext, withAppWorkContext } from './context.work.server.js';
import { withAppSiteContext } from './context.site.server.js';
import { withAppSubmissionContext } from './context.submission.server.js';

/** A real `Context` after the real verifier: a browser session user. */
async function makeContext(request: Request) {
  const user = makeUser({ id: 'user-1', work_roles: [], site_roles: [] });
  state.prisma = fakePrisma({ users: [user] });
  const ctx = new Context(testConfig(), {} as any, {} as any, request);
  await ctx.verifyCurvenoteSessionToken(userToken(user));
  return ctx;
}

function makeArgs(params: Record<string, string>, path: string) {
  return {
    params,
    request: new Request(`https://example.com${path}`),
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isSafeRouteParam', () => {
  test('accepts normal ids and site names', () => {
    expect(isSafeRouteParam('0190a4b2-7c3d-7f2e-9a1b-2c3d4e5f6a7b')).toBe(true);
    expect(isSafeRouteParam('test-site')).toBe(true);
  });

  test('rejects NUL and other control characters', () => {
    expect(isSafeRouteParam('a\u0000b')).toBe(false);
    expect(isSafeRouteParam('a\nb')).toBe(false);
    expect(isSafeRouteParam('a\u007fb')).toBe(false);
  });
});

describe('withContext', () => {
  test('rejects 404 for a control character in any route param, before auth or config', async () => {
    // The real withContext — the mocked module above delegates only withContext/withAppContext,
    // so importActual reaches the real function; the param check runs before getConfig/auth.
    const real = (
      (await vi.importActual('./context.server.js')) as {
        withContext: (args: any) => Promise<unknown>;
      }
    ).withContext;

    for (const params of <Record<string, string>[]>[
      { workId: 'a\u0000b' },
      { first: '10.1234', second: 'a\u0000b' },
      { '*': 'a\u0000b/c' },
      { siteName: 'ok', versionId: 'a\u0000b' },
    ]) {
      await expect(real(makeArgs(params, '/v1/x'))).rejects.toMatchObject({ status: 404 });
    }
    expect(getConfig).not.toHaveBeenCalled();
  });
});

describe('workId route param', () => {
  const args = makeArgs({ workId: 'a\u0000b' }, '/app/works/a%00b');

  test('withSecureWorkContext rejects 404 before any work lookup', async () => {
    withContext.mockResolvedValue(await makeContext(args.request));

    await expect(withSecureWorkContext(args, ['work:id:read'])).rejects.toMatchObject({
      status: 404,
    });
    expect(dbGetWork).not.toHaveBeenCalled();
    expect(dbGetUserWorkRoles).not.toHaveBeenCalled();
  });

  test('withAppWorkContext rejects 404 before any work lookup', async () => {
    withContext.mockResolvedValue(await makeContext(args.request));

    await expect(
      withAppWorkContext(args, ['work:id:read'], { redirect: false }),
    ).rejects.toMatchObject({
      status: 404,
    });
    expect(dbGetWork).not.toHaveBeenCalled();
    expect(dbGetUserWorkRoles).not.toHaveBeenCalled();
  });
});

describe('siteName route param', () => {
  test('withAppSiteContext rejects 404 before any site lookup', async () => {
    const args = makeArgs({ siteName: 'a\u0000b' }, '/app/sites/a%00b');
    withContext.mockResolvedValue(await makeContext(args.request));

    await expect(
      withAppSiteContext(args, ['site:submissions:read'], { redirect: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(dbGetSite).not.toHaveBeenCalled();
  });
});

describe('submission route params', () => {
  test('withAppSubmissionContext rejects 404 for a NUL submissionId before any lookup', async () => {
    const args = makeArgs(
      { siteName: 'site-a', submissionId: 'a\u0000b' },
      '/app/sites/site-a/submissions/a%00b',
    );
    withContext.mockResolvedValue(await makeContext(args.request));

    await expect(
      withAppSubmissionContext(args, ['site:submissions:read'], { redirect: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(dbGetSite).not.toHaveBeenCalled();
    expect(dbGetSubmission).not.toHaveBeenCalled();
  });
});
