/**
 * The legacy site, work and submission contexts apply the same inactive-account policy as
 * `withAPISecureContext`. An inactive user is refused before the wrapper looks up resource access,
 * even when the user holds the roles that would otherwise let them through.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SiteRole, WorkRole } from '@curvenote/scms-db';
import { site as siteScopes, work as workScopes } from '@curvenote/scms-core/server';
import { Context } from './context.server.js';
import {
  argsFor,
  fakePrisma,
  makeUser,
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
const accessRead = vi.fn();
const accessSubmit = vi.fn();
const submissionReadFindFirst = vi.fn();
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

vi.mock('./loaders/sites/access/index.js', () => ({
  read: (...args: unknown[]) => accessRead(...args),
  submit: (...args: unknown[]) => accessSubmit(...args),
}));

vi.mock('./loaders/sites/submissions/get.server.js', () => ({
  dbGetSubmission: (...args: unknown[]) => dbGetSubmission(...args),
  formatSubmissionDTO: vi.fn(),
}));

vi.mock('./loaders/sites/submissions/versions/get.server.js', () => ({
  formatSubmissionVersionDTO: vi.fn(),
}));

vi.mock('./loaders/works/get.server.js', () => ({
  dbGetWork: (...args: unknown[]) => dbGetWork(...args),
  dbGetUserWorkRoles: (...args: unknown[]) => dbGetUserWorkRoles(...args),
  formatWorkDTO: vi.fn(),
  getCanonicalOrLatestVersion: vi.fn(),
}));

import { withAPISiteContext } from './context.site.server.js';
import { withSecureSiteContext } from './context.site.secure.server.js';
import { withAppWorkContext, withSecureWorkContext } from './context.work.server.js';
import {
  withAppSubmissionContext,
  withScopedSubmissionContext,
} from './context.submission.server.js';
import { withCurvenoteSubmissionReadSiteContext } from './loaders/sites/submissions/read.server.js';

const siteRow = {
  id: 'site-a',
  name: 'site-a',
  private: false,
  restricted: false,
  metadata: { title: 'Site A' },
};
const workRow = { id: '11111111-2222-4333-8444-555555555555', versions: [] };
const submissionRow = {
  id: 'sub-1',
  site_id: 'site-a',
  work_id: '11111111-2222-4333-8444-555555555555',
  versions: [],
};

const privilegedUser = (inactive: Partial<FixtureUser>) =>
  makeUser({
    id: 'user-1',
    site_roles: [{ site: { id: 'site-a', name: 'site-a' }, role: SiteRole.ADMIN }],
    work_roles: [{ work_id: '11111111-2222-4333-8444-555555555555', role: WorkRole.OWNER }],
    ...inactive,
  });

async function makeContext(request: Request, user: FixtureUser) {
  state.prisma = {
    ...fakePrisma({ users: [user] }),
    submission: { findFirst: submissionReadFindFirst },
  };
  const ctx = new Context(testConfig(), {} as any, {} as any, request);
  await ctx.verifyCurvenoteSessionToken(userToken(user));
  return ctx;
}

type LegacyCase = {
  name: string;
  makeArgs: () => ReturnType<typeof argsFor>;
  run: (args: ReturnType<typeof argsFor>) => Promise<unknown>;
  authorizationChecks: () => unknown[];
};

const cases: LegacyCase[] = [
  {
    name: 'withAPISiteContext',
    makeArgs: () =>
      argsFor('PATCH', '/v1/sites/site-a', {
        params: { siteName: 'site-a' },
        body: JSON.stringify({}),
      }),
    run: (args) => withAPISiteContext(args, [siteScopes.update]),
    authorizationChecks: () => [dbGetSite],
  },
  {
    name: 'withSecureSiteContext',
    makeArgs: () =>
      argsFor('PATCH', '/v1/sites/site-a/works', {
        params: { siteName: 'site-a' },
        body: JSON.stringify({}),
      }),
    run: (args) => withSecureSiteContext(args),
    authorizationChecks: () => [dbGetSite, accessSubmit],
  },
  {
    name: 'withSecureSiteContext GET',
    makeArgs: () =>
      argsFor('GET', '/v1/sites/site-a/collections', {
        params: { siteName: 'site-a' },
      }),
    run: (args) => withSecureSiteContext(args),
    authorizationChecks: () => [dbGetSite, accessRead],
  },
  {
    name: 'withSecureWorkContext',
    makeArgs: () =>
      argsFor('PATCH', '/v1/works/11111111-2222-4333-8444-555555555555', {
        params: { workId: '11111111-2222-4333-8444-555555555555' },
        body: JSON.stringify({}),
      }),
    run: (args) => withSecureWorkContext(args, [workScopes.id.update]),
    authorizationChecks: () => [dbGetWork, dbGetUserWorkRoles],
  },
  {
    name: 'withAppWorkContext',
    makeArgs: () =>
      argsFor('GET', '/app/works/11111111-2222-4333-8444-555555555555/versions', {
        params: { workId: '11111111-2222-4333-8444-555555555555' },
      }),
    run: (args) => withAppWorkContext(args, [workScopes.id.read], { redirect: false }),
    authorizationChecks: () => [dbGetWork],
  },
  {
    name: 'withScopedSubmissionContext',
    makeArgs: () =>
      argsFor('PATCH', '/v1/sites/site-a/submissions/sub-1', {
        params: { siteName: 'site-a', submissionId: 'sub-1' },
        body: JSON.stringify({}),
      }),
    run: (args) =>
      withScopedSubmissionContext(args, [
        siteScopes.submissions.update,
        workScopes.id.submissions.update,
      ]),
    authorizationChecks: () => [
      dbGetSite,
      dbGetSubmission,
      dbGetUserSiteRoles,
      dbGetUserWorkRoles,
      dbGetWork,
    ],
  },
  {
    name: 'withCurvenoteSubmissionReadSiteContext',
    makeArgs: () =>
      argsFor('GET', '/v1/sites/site-a/submissions/sub-1/versions', {
        params: { siteName: 'site-a', submissionId: 'sub-1' },
      }),
    run: (args) =>
      withCurvenoteSubmissionReadSiteContext(args, [
        siteScopes.submissions.read,
        workScopes.id.submissions.read,
      ]),
    authorizationChecks: () => [
      dbGetSite,
      submissionReadFindFirst,
      dbGetUserSiteRoles,
      dbGetUserWorkRoles,
    ],
  },
  {
    name: 'withAppSubmissionContext',
    makeArgs: () =>
      argsFor('GET', '/app/sites/site-a/submissions/sub-1', {
        params: { siteName: 'site-a', submissionId: 'sub-1' },
      }),
    run: (args) =>
      withAppSubmissionContext(
        args,
        [siteScopes.submissions.read, workScopes.id.submissions.read],
        { redirect: false },
      ),
    authorizationChecks: () => [
      dbGetSite,
      dbGetSubmission,
      dbGetUserSiteRoles,
      dbGetUserWorkRoles,
      dbGetWork,
    ],
  },
];

const inactiveUsers: [string, () => FixtureUser][] = [
  ['disabled', () => privilegedUser({ disabled: true })],
  ['pending', () => privilegedUser({ pending: true })],
  ['waiting for approval', () => privilegedUser({ ready_for_approval: true })],
  [
    'waiting for approval and no longer pending',
    () => privilegedUser({ ready_for_approval: true, pending: false }),
  ],
];

beforeEach(() => {
  vi.clearAllMocks();
  dbGetSite.mockResolvedValue(siteRow);
  dbGetSubmission.mockResolvedValue(submissionRow);
  dbGetWork.mockResolvedValue(workRow);
  dbGetUserSiteRoles.mockResolvedValue([
    { site_id: 'site-a', site: { id: 'site-a', name: 'site-a' }, role: SiteRole.ADMIN },
  ]);
  dbGetUserWorkRoles.mockResolvedValue([
    { work_id: '11111111-2222-4333-8444-555555555555', user_id: 'user-1', role: WorkRole.OWNER },
  ]);
  accessRead.mockResolvedValue(true);
  accessSubmit.mockResolvedValue(true);
  submissionReadFindFirst.mockResolvedValue({
    id: 'sub-1',
    work_id: '11111111-2222-4333-8444-555555555555',
    site: { id: 'site-a', private: false, restricted: false },
    versions: [],
  });
});

describe('legacy resource contexts refuse inactive accounts', () => {
  test.each(cases)('$name still admits an active privileged user', async ({ makeArgs, run }) => {
    const args = makeArgs();
    withContext.mockResolvedValue(await makeContext(args.request, privilegedUser({})));

    await expect(run(args)).resolves.toBeTruthy();
  });

  for (const legacyCase of cases) {
    describe(legacyCase.name, () => {
      test.each(inactiveUsers)('a %s account gets 401 before authorization', async (_, make) => {
        const args = legacyCase.makeArgs();
        withContext.mockResolvedValue(await makeContext(args.request, make()));

        const thrown = await legacyCase.run(args).catch((err) => err);

        expect(thrown).toBeInstanceOf(Response);
        expect((thrown as Response).status).toBe(401);
        for (const check of legacyCase.authorizationChecks()) {
          expect(check).not.toHaveBeenCalled();
        }
      });
    });
  }

  test('allows an anonymous caller to reach a public-site GET access check', async () => {
    const args = argsFor('GET', '/v1/sites/site-a/collections', {
      params: { siteName: 'site-a' },
    });
    const ctx = await makeContext(args.request, privilegedUser({}));
    ctx.user = undefined;
    withContext.mockResolvedValue(ctx);

    await expect(withSecureSiteContext(args)).resolves.toBeTruthy();
    expect(accessRead).toHaveBeenCalledOnce();
  });
});
