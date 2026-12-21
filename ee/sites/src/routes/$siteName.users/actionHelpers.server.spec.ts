// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';

const mocks = vi.hoisted(() => ({
  dbGetSiteRolesOf: vi.fn(),
  dbCountOtherSiteAdmins: vi.fn(),
  grantSiteUserRole: vi.fn(),
  revokeSiteUserRole: vi.fn(),
  userHasSiteScope: vi.fn(),
}));
vi.mock('./db.server.js', () => ({
  dbGetSiteRolesOf: mocks.dbGetSiteRolesOf,
  dbCountOtherSiteAdmins: mocks.dbCountOtherSiteAdmins,
}));
vi.mock('@curvenote/scms-server', () => ({
  sites: {
    users: {
      grantSiteUserRole: mocks.grantSiteUserRole,
      revokeSiteUserRole: mocks.revokeSiteUserRole,
    },
  },
  userHasSiteScope: mocks.userHasSiteScope,
}));

const { actionSiteUsers, planChanges, SiteUsersFormSchema } =
  await import('./actionHelpers.server.js');

const ctx = { user: { id: 'u-me' }, site: { id: 's-1' } } as SiteContextWithUser;

/** The status and body of a failure, or the plain result. */
function read(result: any) {
  if (result?.type === 'DataWithResponseInit') {
    return { status: result.init?.status, ...result.data };
  }
  return result;
}

function form(entries: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return SiteUsersFormSchema.parse(fd);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.userHasSiteScope.mockReturnValue(true);
  mocks.dbCountOtherSiteAdmins.mockResolvedValue(1);
  mocks.grantSiteUserRole.mockResolvedValue({ ok: true, info: 'granted' });
  mocks.revokeSiteUserRole.mockResolvedValue({ ok: true, info: 'revoked' });
});

describe('the users form', () => {
  test('takes several people at once', () => {
    const parsed = form([
      ['intent', 'grant'],
      ['userId', 'u-a'],
      ['userId', 'u-b'],
      ['role', 'MEMBER'],
    ]);
    expect(parsed.userId).toEqual(['u-a', 'u-b']);
  });

  test('needs a role to grant or set, but not to remove', () => {
    expect(() =>
      form([
        ['intent', 'set'],
        ['userId', 'u-a'],
      ]),
    ).toThrow();
    expect(
      form([
        ['intent', 'remove'],
        ['userId', 'u-a'],
      ]).intent,
    ).toBe('remove');
  });

  test('refuses roles that are not given on this page', () => {
    expect(() =>
      form([
        ['intent', 'grant'],
        ['userId', 'u-a'],
        ['role', 'PUBLIC'],
      ]),
    ).toThrow();
  });
});

describe('planChanges', () => {
  const current = new Map([
    ['u-a', ['ADMIN', 'MEMBER']],
    ['u-b', ['SUBMITTER']],
  ]) as any;

  test('set makes the role their only one', () => {
    const plan = planChanges({ intent: 'set', userId: ['u-a'], role: 'MEMBER' }, current);
    expect(plan).toEqual([{ userId: 'u-a', grant: undefined, revoke: ['ADMIN'] }]);
  });

  test('grant adds the role and keeps the rest', () => {
    const plan = planChanges({ intent: 'grant', userId: ['u-b'], role: 'MEMBER' }, current);
    expect(plan).toEqual([{ userId: 'u-b', grant: 'MEMBER', revoke: [] }]);
  });

  test('remove takes every role away', () => {
    const plan = planChanges({ intent: 'remove', userId: ['u-a'] }, current);
    expect(plan).toEqual([{ userId: 'u-a', revoke: ['ADMIN', 'MEMBER'] }]);
  });
});

describe('actionSiteUsers', () => {
  test('changes a role: grants the new one, then revokes the old', async () => {
    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map([['u-a', ['SUBMITTER']]]));
    const result = await actionSiteUsers(ctx, {
      intent: 'set',
      userId: ['u-a'],
      role: 'MEMBER',
    });
    expect(read(result)).toEqual({ ok: true, count: 1 });
    expect(mocks.grantSiteUserRole).toHaveBeenCalledWith(ctx, { userId: 'u-a', role: 'MEMBER' });
    expect(mocks.revokeSiteUserRole).toHaveBeenCalledWith(ctx, {
      userId: 'u-a',
      role: 'SUBMITTER',
    });
  });

  test('refuses to change your own roles, and changes no one', async () => {
    const result = await actionSiteUsers(ctx, { intent: 'remove', userId: ['u-a', 'u-me'] });
    expect(read(result).status).toBe(403);
    expect(mocks.revokeSiteUserRole).not.toHaveBeenCalled();
  });

  test('only someone who manages admins gives or takes Admin', async () => {
    mocks.userHasSiteScope.mockReturnValue(false);
    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map([['u-a', ['ADMIN']]]));
    const takeAway = await actionSiteUsers(ctx, { intent: 'remove', userId: ['u-a'] });
    expect(read(takeAway).status).toBe(403);

    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map([['u-b', ['MEMBER']]]));
    const give = await actionSiteUsers(ctx, { intent: 'set', userId: ['u-b'], role: 'ADMIN' });
    expect(read(give).status).toBe(403);
    expect(mocks.grantSiteUserRole).not.toHaveBeenCalled();
    expect(mocks.revokeSiteUserRole).not.toHaveBeenCalled();
  });

  test('without managing admins, Site Editors and Submitters can still be changed', async () => {
    mocks.userHasSiteScope.mockReturnValue(false);
    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map([['u-b', ['SUBMITTER']]]));
    const result = await actionSiteUsers(ctx, { intent: 'set', userId: ['u-b'], role: 'MEMBER' });
    expect(read(result)).toEqual({ ok: true, count: 1 });
  });

  test('never leaves the site without an Admin', async () => {
    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map([['u-a', ['ADMIN']]]));
    mocks.dbCountOtherSiteAdmins.mockResolvedValue(0);
    const result = await actionSiteUsers(ctx, { intent: 'set', userId: ['u-a'], role: 'MEMBER' });
    expect(read(result).status).toBe(409);
    expect(mocks.dbCountOtherSiteAdmins).toHaveBeenCalledWith('s-1', ['u-a']);
    expect(mocks.grantSiteUserRole).not.toHaveBeenCalled();
  });

  test('passes on the reason a grant was refused', async () => {
    mocks.dbGetSiteRolesOf.mockResolvedValue(new Map());
    mocks.grantSiteUserRole.mockResolvedValue({ ok: false, status: 404, message: 'no user' });
    const result = await actionSiteUsers(ctx, {
      intent: 'grant',
      userId: ['u-nobody'],
      role: 'SUBMITTER',
    });
    expect(read(result)).toMatchObject({
      status: 404,
      error: { type: 'general', message: 'no user' },
    });
  });
});
