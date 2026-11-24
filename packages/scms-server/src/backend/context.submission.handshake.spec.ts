/**
 * Handshake tokens must be able to update submission status (job callbacks)
 * without holding site:submissions:update on the site — matching withAPISiteContext.
 *
 * `withContext` is mocked to return a real `Context` whose handshake, CLI token or session was set
 * by the real verifier from a real signed token (`@curvenote/scms-server/testing`); nothing here
 * sets a private field on the context.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SiteRole, SystemRole } from '@curvenote/scms-db';
import { Context } from './context.server.js';
import {
  fakePrisma,
  legacy,
  makeUser,
  testConfig,
  userToken,
  TEST_IDS,
  type FixtureUser,
} from '../testing/index.js';

const withContext = vi.fn();
const dbGetSite = vi.fn();
const dbGetSubmission = vi.fn();
const dbGetWork = vi.fn();
const state = vi.hoisted(() => ({ prisma: undefined as unknown }));

vi.mock('./context.server.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    withContext: (...args: unknown[]) => withContext(...args),
  };
});

vi.mock('./prisma.server.js', () => ({
  getPrismaClient: async () => state.prisma,
}));

vi.mock('./loaders/sites/get.server.js', () => ({
  dbGetSite: (...args: unknown[]) => dbGetSite(...args),
  dbGetUserSiteRoles: vi.fn(),
}));

vi.mock('./loaders/sites/submissions/get.server.js', () => ({
  dbGetSubmission: (...args: unknown[]) => dbGetSubmission(...args),
  formatSubmissionDTO: vi.fn(),
}));

vi.mock('./loaders/works/get.server.js', () => ({
  dbGetWork: (...args: unknown[]) => dbGetWork(...args),
  dbGetUserWorkRoles: vi.fn(),
  formatWorkDTO: vi.fn(),
  getCanonicalOrLatestVersion: vi.fn(),
}));

vi.mock('./loaders/sites/submissions/versions/get.server.js', () => ({
  formatSubmissionVersionDTO: vi.fn(),
}));

import { withAPISubmissionContext } from './context.submission.server.js';
import { site } from '@curvenote/scms-core/server';

const siteRow = {
  id: 'site-1',
  name: 'test-site',
  private: true,
  restricted: true,
  metadata: { title: 'Test Site' },
};

const submissionRow = {
  id: 'sub-1',
  site_id: 'site-1',
  work_id: 'work-1',
  versions: [],
};

const workRow = { id: 'work-1', versions: [] };

function makeArgs() {
  return {
    params: { siteName: 'test-site', submissionId: 'sub-1' },
    request: new Request('https://example.com/v1/sites/test-site/submissions/sub-1/status', {
      method: 'PUT',
    }),
  } as any;
}

/**
 * The service account the handshake loads. It holds no site scopes (a SERVICE system role), so a
 * handshake that falls through to the user path is refused on scopes, as before.
 */
function serviceAccount() {
  return makeUser({ id: TEST_IDS.serviceAccount, system_role: SystemRole.SERVICE });
}

/**
 * A real `Context` after the real verifier: a job handshake, a CLI session token for `user`, or a
 * browser session for `user` (no CLI token).
 */
async function makeContext(
  request: Request,
  opts: { handshake?: boolean; curvenote?: boolean; user?: FixtureUser } = {},
) {
  state.prisma = fakePrisma({ users: [serviceAccount(), ...(opts.user ? [opts.user] : [])] });
  const ctx = new Context(testConfig(), {} as any, {} as any, request);
  if (opts.handshake) {
    await ctx.verifyHandshakeToken(legacy.jobToken('job-1', 'jobs'), { allowJobHandshake: true });
  } else if (opts.user && opts.curvenote) {
    await ctx.verifyCurvenoteSessionToken(userToken(opts.user));
  } else if (opts.user) {
    await ctx.verifySession({ get: () => ({ userId: opts.user!.id }) } as any);
  }
  return ctx;
}

function userWithSiteAdmin(siteId = 'site-1') {
  return makeUser({
    id: 'user-1',
    site_roles: [{ site: { id: siteId, name: 'test-site' }, role: SiteRole.ADMIN }],
  });
}

describe('withAPISubmissionContext handshake', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbGetSite.mockResolvedValue(siteRow);
    dbGetSubmission.mockResolvedValue(submissionRow);
    dbGetWork.mockResolvedValue(workRow);
  });

  test('allows handshake without site scopes when allowHandshake is true', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, { handshake: true }));

    const ctx = await withAPISubmissionContext(args, [site.submissions.update], {
      allowHandshake: true,
    });

    expect(ctx.submission.id).toBe('sub-1');
    expect(ctx.site.name).toBe('test-site');
    expect(withContext).toHaveBeenCalledTimes(1);
  });

  test('rejects handshake when allowHandshake is not set', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, { handshake: true }));

    // Falls through to withAppSubmissionContext; SA has no site scopes → 404
    await expect(withAPISubmissionContext(args, [site.submissions.update])).rejects.toMatchObject({
      status: 404,
    });
    // Outer withContext skipped when allowHandshake is unset — only app path resolves once
    expect(withContext).toHaveBeenCalledTimes(1);
  });

  test('still 404s when submission is missing even with handshake', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, { handshake: true }));
    dbGetSubmission.mockResolvedValue(null);

    await expect(
      withAPISubmissionContext(args, [site.submissions.update], {
        allowHandshake: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('404 when submission belongs to a different site', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, { handshake: true }));
    dbGetSubmission.mockResolvedValue({ ...submissionRow, site_id: 'other-site' });

    await expect(
      withAPISubmissionContext(args, [site.submissions.update], {
        allowHandshake: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('withAPISubmissionContext user auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbGetSite.mockResolvedValue(siteRow);
    dbGetSubmission.mockResolvedValue(submissionRow);
    dbGetWork.mockResolvedValue(workRow);
  });

  test('succeeds for curvenote-authorized user with matching site scope', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, {
        curvenote: true,
        user: userWithSiteAdmin(),
      }),
    );

    const ctx = await withAPISubmissionContext(args, [site.submissions.update]);
    expect(ctx.submission.id).toBe('sub-1');
    expect(ctx.site.id).toBe('site-1');
    expect(withContext).toHaveBeenCalledTimes(1);
  });

  test('401 when curvenote token is missing', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, {
        curvenote: false,
        user: userWithSiteAdmin(),
      }),
    );

    await expect(withAPISubmissionContext(args, [site.submissions.update])).rejects.toMatchObject({
      status: 401,
    });
  });
});
