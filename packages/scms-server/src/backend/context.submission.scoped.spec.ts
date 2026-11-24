/**
 * The URL site must own the submission. A submission on site B must not be
 * reachable through site A's URL, whatever scopes the user holds on site A or on the work.
 *
 * `withContext` is mocked to return a real `Context` whose CLI token or session was set by the real
 * verifier from a real signed token (`@curvenote/scms-server/testing`); nothing here sets a private
 * field on the context.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SiteRole, WorkRole } from '@curvenote/scms-db';
import { site, work } from '@curvenote/scms-core/server';
import { Context } from './context.server.js';
import {
  fakePrisma,
  makeUser as makeFixtureUser,
  testConfig,
  userToken,
  type FixtureUser,
} from '../testing/index.js';

const withContext = vi.fn();
const dbGetSite = vi.fn();
const dbGetUserSiteRoles = vi.fn();
const dbGetSubmission = vi.fn();
const dbGetWork = vi.fn();
const dbGetUserWorkRoles = vi.fn();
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
  dbGetUserSiteRoles: (...args: unknown[]) => dbGetUserSiteRoles(...args),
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

import {
  withAppSubmissionContext,
  withCurvenoteSubmissionContext,
  withScopedSubmissionContext,
} from './context.submission.server.js';

/** Site A: the site in the URL. Public and unrestricted, so work roles are considered. */
const siteA = {
  id: 'site-a',
  name: 'site-a',
  private: false,
  restricted: false,
  metadata: { title: 'Site A' },
};

const submissionOnA = {
  id: 'sub-1',
  site_id: 'site-a',
  work_id: 'work-1',
  versions: [],
};

/** The same submission id, but owned by private site B. */
const submissionOnB = { ...submissionOnA, site_id: 'site-b' };

const workRow = { id: 'work-1', versions: [] };

const readScopes = [work.id.submissions.read, site.submissions.read];
const versionCreateScopes = [site.submissions.versions.create, work.id.submissions.versions.create];

function makeArgs() {
  return {
    params: { siteName: 'site-a', submissionId: 'sub-1' },
    request: new Request('https://example.com/v1/sites/site-a/submissions/sub-1'),
  } as any;
}

const siteAdminOnA = [
  { site_id: 'site-a', site: { id: 'site-a', name: 'site-a' }, role: SiteRole.ADMIN },
];
const workOwner = [{ work_id: 'work-1', user_id: 'user-1', role: WorkRole.OWNER }];

function makeUser(
  roles: {
    site_roles?: typeof siteAdminOnA;
    work_roles?: typeof workOwner;
  } = {},
) {
  return makeFixtureUser({
    id: 'user-1',
    site_roles: (roles.site_roles ?? []).map(({ site: s, role }) => ({ site: s, role })),
    work_roles: (roles.work_roles ?? []).map(({ work_id, role }) => ({ work_id, role })),
  });
}

/** A real `Context` after the real verifier: a CLI session token, or a browser session. */
async function makeContext(
  request: Request,
  opts: { curvenote?: boolean; user?: FixtureUser } = {},
) {
  const user = opts.user ?? makeUser();
  state.prisma = fakePrisma({ users: [user] });
  const ctx = new Context(testConfig(), {} as any, {} as any, request);
  if (opts.curvenote ?? true) {
    await ctx.verifyCurvenoteSessionToken(userToken(user));
  } else {
    await ctx.verifySession({ get: () => ({ userId: user.id }) } as any);
  }
  return ctx;
}

beforeEach(() => {
  vi.clearAllMocks();
  dbGetSite.mockResolvedValue(siteA);
  dbGetSubmission.mockResolvedValue(submissionOnA);
  dbGetWork.mockResolvedValue(workRow);
  dbGetUserSiteRoles.mockResolvedValue([]);
  dbGetUserWorkRoles.mockResolvedValue([]);
});

describe('withScopedSubmissionContext', () => {
  test('succeeds when the submission is on the URL site and the user has site scope', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);

    const ctx = await withScopedSubmissionContext(args, readScopes);

    expect(ctx.submission.id).toBe('sub-1');
    expect(ctx.site.id).toBe('site-a');
  });

  test('404 for a site B submission through site A for a site A admin', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(withScopedSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 404,
    });
    expect(dbGetWork).not.toHaveBeenCalled();
  });

  test('404 for a site B submission through public site A for a work owner', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserWorkRoles.mockResolvedValue(workOwner);
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(withScopedSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 404,
    });
    expect(dbGetWork).not.toHaveBeenCalled();
  });

  test('404, not 403, for a site B submission when the user has no scope', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(withScopedSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 404,
    });
  });

  test('403 for a submission on the URL site when the user has no scope', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));

    await expect(withScopedSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 403,
    });
  });

  test('404 when posting a version to a site B submission through site A', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);
    dbGetSubmission.mockResolvedValue(submissionOnB);

    // The versions POST route gets no context, so it never reaches the version create
    await expect(withScopedSubmissionContext(args, versionCreateScopes)).rejects.toMatchObject({
      status: 404,
    });
    expect(dbGetWork).not.toHaveBeenCalled();
  });

  test('404 response, not a thrown function, when the work is missing', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);
    dbGetWork.mockResolvedValue(null);

    const error = await withScopedSubmissionContext(args, readScopes).catch((e) => e);
    expect(typeof error).not.toBe('function');
    expect(error).toMatchObject({ status: 404 });
  });
});

describe('withCurvenoteSubmissionContext', () => {
  test('401 without a curvenote token', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, { curvenote: false }));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);

    await expect(withCurvenoteSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 401,
    });
  });

  test('404 for a site B submission through site A', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request));
    dbGetUserSiteRoles.mockResolvedValue(siteAdminOnA);
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(withCurvenoteSubmissionContext(args, readScopes)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('withAppSubmissionContext', () => {
  test('succeeds when the submission is on the URL site and the user has site scope', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, { user: makeUser({ site_roles: siteAdminOnA }) }),
    );

    const ctx = await withAppSubmissionContext(args, readScopes, { redirect: false });

    expect(ctx.submission.id).toBe('sub-1');
    expect(ctx.site.id).toBe('site-a');
  });

  test('404 for a site B submission through site A for a site A admin', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, { user: makeUser({ site_roles: siteAdminOnA }) }),
    );
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(
      withAppSubmissionContext(args, readScopes, { redirect: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(dbGetWork).not.toHaveBeenCalled();
  });

  test('404 for a site B submission through public site A for a work owner', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, { user: makeUser({ work_roles: workOwner }) }),
    );
    dbGetSubmission.mockResolvedValue(submissionOnB);

    await expect(
      withAppSubmissionContext(args, readScopes, { redirect: false }),
    ).rejects.toMatchObject({ status: 404 });
    expect(dbGetWork).not.toHaveBeenCalled();
  });

  test('redirects for a site B submission through site A by default', async () => {
    const args = makeArgs();
    withContext.mockResolvedValue(
      await makeContext(args.request, { user: makeUser({ site_roles: siteAdminOnA }) }),
    );
    dbGetSubmission.mockResolvedValue(submissionOnB);

    const error = await withAppSubmissionContext(args, readScopes).catch((e) => e);
    expect(error).toBeInstanceOf(Response);
    expect(error.status).toBe(302);
    expect(error.headers.get('Location')).toBe('/app');
    expect(dbGetWork).not.toHaveBeenCalled();
  });
});
