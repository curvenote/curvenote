/**
 * Creating a work version needs work:update on the work (Owner, Contributor), or site access
 * through the `?submission=` path. A Viewer gets 403, with or without `?submission=`, and a user
 * with no role gets 404.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { WorkRole } from '@curvenote/scms-db';
import { error404, site } from '@curvenote/scms-core/server';

const dbGetWorkForUser = vi.fn();
const dbGetUserWorkRoles = vi.fn();
const getWorkFromSubmission = vi.fn();
const workUpdate = vi.fn();

vi.mock('../get.server.js', () => ({
  dbGetWorkForUser: (...args: unknown[]) => dbGetWorkForUser(...args),
  dbGetUserWorkRoles: (...args: unknown[]) => dbGetUserWorkRoles(...args),
  getWorkFromSubmission: (...args: unknown[]) => getWorkFromSubmission(...args),
  formatWorkDTO: vi.fn(() => ({ id: 'work-1' })),
}));

const getCreateWorkVersionDataFromMyst = vi.fn();
vi.mock('../create.server.js', () => ({
  getCreateWorkVersionDataFromMyst: (...args: unknown[]) =>
    getCreateWorkVersionDataFromMyst(...args),
}));

const assertCanAttachCdnKey = vi.fn();
vi.mock('../../../uploads/commitAccess.server.js', () => ({
  assertCanAttachCdnKey: (...args: unknown[]) => assertCanAttachCdnKey(...args),
}));

vi.mock('../../../prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        work: {
          findUnique: vi.fn(async () => ({ doi: null, contains: [] })),
          update: workUpdate,
        },
        activity: { create: vi.fn() },
      }),
  })),
}));

import createWorkVersion from './create.server.js';
import { makeUser, routeCtx } from '../../../../testing/index.js';

const workRow = { id: 'work-1', versions: [] };

function makeCtx() {
  return routeCtx({ user: makeUser({ id: 'user-1' }) }) as any;
}

function workRoles(role: WorkRole) {
  return [{ id: 'wu-1', work_id: 'work-1', user_id: 'user-1', role }];
}

describe('works.versions.create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workUpdate.mockResolvedValue({ id: 'work-1', versions: [{ id: 'wv-1' }] });
    dbGetWorkForUser.mockResolvedValue(null);
    dbGetUserWorkRoles.mockResolvedValue([]);
  });

  test.each([WorkRole.OWNER, WorkRole.CONTRIBUTOR])('creates a version for a %s', async (role) => {
    dbGetWorkForUser.mockResolvedValue(workRow);
    dbGetUserWorkRoles.mockResolvedValue(workRoles(role));
    await expect(createWorkVersion(makeCtx(), 'work-1', {})).resolves.toEqual({ id: 'work-1' });
    expect(dbGetUserWorkRoles).toHaveBeenCalledWith('user-1', 'work-1');
    expect(workUpdate).toHaveBeenCalledOnce();
  });

  test('returns 403 for a Viewer', async () => {
    dbGetWorkForUser.mockResolvedValue(workRow);
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.VIEWER));
    await expect(createWorkVersion(makeCtx(), 'work-1', {})).rejects.toMatchObject({
      status: 403,
    });
    expect(workUpdate).not.toHaveBeenCalled();
  });

  test('returns 404 for a user with no role on the work', async () => {
    await expect(createWorkVersion(makeCtx(), 'work-1', {})).rejects.toMatchObject({
      status: 404,
    });
    expect(workUpdate).not.toHaveBeenCalled();
  });

  test('creates a version for a user with no role but site access via ?submission=', async () => {
    getWorkFromSubmission.mockResolvedValue({ work: workRow });
    await expect(createWorkVersion(makeCtx(), 'work-1', {}, 'sub-1')).resolves.toEqual({
      id: 'work-1',
    });
    expect(getWorkFromSubmission).toHaveBeenCalledWith(
      expect.anything(),
      'work-1',
      'sub-1',
      site.submissions.versions.create,
    );
    expect(workUpdate).toHaveBeenCalledOnce();
  });

  test('returns 403 for a Viewer without site access via ?submission=', async () => {
    dbGetWorkForUser.mockResolvedValue(workRow);
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.VIEWER));
    getWorkFromSubmission.mockRejectedValue(error404());
    await expect(createWorkVersion(makeCtx(), 'work-1', {}, 'sub-1')).rejects.toMatchObject({
      status: 403,
    });
    expect(workUpdate).not.toHaveBeenCalled();
  });

  test('creates a version for a Viewer with site access via ?submission=', async () => {
    dbGetWorkForUser.mockResolvedValue(workRow);
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.VIEWER));
    getWorkFromSubmission.mockResolvedValue({ work: workRow });
    await expect(createWorkVersion(makeCtx(), 'work-1', {}, 'sub-1')).resolves.toEqual({
      id: 'work-1',
    });
    expect(workUpdate).toHaveBeenCalledOnce();
  });

  test('returns 404 for a user with no role and no site access via ?submission=', async () => {
    getWorkFromSubmission.mockRejectedValue(error404());
    await expect(createWorkVersion(makeCtx(), 'work-1', {}, 'sub-1')).rejects.toMatchObject({
      status: 404,
    });
    expect(workUpdate).not.toHaveBeenCalled();
  });

  /**
   * The version's `cdn_key` comes from the request, so it is attached only when
   * the caller could commit to it (`assertCanAttachCdnKey`, proven with real credentials in
   * tests/uploads/commitAccess.test.ts), and before the server reads that key's `config.json`.
   */
  describe('the cdn_key is checked before it is read or attached', () => {
    const PRV = 'https://prv.example.com/';
    const VICTIM_KEY = '0190c3a4-0000-7000-8000-00000000000a';
    const FRESH_KEY = '0190c3a4-0000-7000-8000-00000000000f';

    beforeEach(() => {
      dbGetWorkForUser.mockResolvedValue(workRow);
      dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.OWNER));
      getCreateWorkVersionDataFromMyst.mockResolvedValue({ title: 'From MyST' });
    });

    test("another work's key is refused: its config is not read, no version is written", async () => {
      assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
      const ctx = makeCtx();
      await expect(
        createWorkVersion(ctx, 'work-1', { cdn: PRV, cdn_key: VICTIM_KEY } as any),
      ).rejects.toMatchObject({ status: 403 });
      expect(assertCanAttachCdnKey).toHaveBeenCalledWith(ctx, PRV, VICTIM_KEY);
      expect(getCreateWorkVersionDataFromMyst).not.toHaveBeenCalled();
      expect(workUpdate).not.toHaveBeenCalled();
    });

    test('the same through ?submission= (site access): refused, nothing read or written', async () => {
      dbGetWorkForUser.mockResolvedValue(null);
      getWorkFromSubmission.mockResolvedValue({ work: workRow });
      assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 403 }));
      await expect(
        createWorkVersion(makeCtx(), 'work-1', { cdn: PRV, cdn_key: VICTIM_KEY } as any, 'sub-1'),
      ).rejects.toMatchObject({ status: 403 });
      expect(getCreateWorkVersionDataFromMyst).not.toHaveBeenCalled();
      expect(workUpdate).not.toHaveBeenCalled();
    });

    test('cdn_key "sub" is refused (400), nothing read or written', async () => {
      assertCanAttachCdnKey.mockRejectedValue(new Response(null, { status: 400 }));
      await expect(
        createWorkVersion(makeCtx(), 'work-1', { cdn: PRV, cdn_key: 'sub' } as any),
      ).rejects.toMatchObject({ status: 400 });
      expect(getCreateWorkVersionDataFromMyst).not.toHaveBeenCalled();
      expect(workUpdate).not.toHaveBeenCalled();
    });

    test('CLI still works: a new version with its freshly staged key reads MyST and is written', async () => {
      assertCanAttachCdnKey.mockResolvedValue(undefined);
      await expect(
        createWorkVersion(makeCtx(), 'work-1', { cdn: PRV, cdn_key: FRESH_KEY } as any),
      ).resolves.toEqual({ id: 'work-1' });
      expect(getCreateWorkVersionDataFromMyst).toHaveBeenCalledOnce();
      expect(workUpdate).toHaveBeenCalledOnce();
    });

    test('a version with no key asks nothing', async () => {
      await createWorkVersion(makeCtx(), 'work-1', {});
      expect(assertCanAttachCdnKey).not.toHaveBeenCalled();
    });

    test('the key is not checked for a caller who may not add a version at all (403 first)', async () => {
      dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.VIEWER));
      await expect(
        createWorkVersion(makeCtx(), 'work-1', { cdn: PRV, cdn_key: FRESH_KEY } as any),
      ).rejects.toMatchObject({ status: 403 });
      expect(assertCanAttachCdnKey).not.toHaveBeenCalled();
    });
  });
});
