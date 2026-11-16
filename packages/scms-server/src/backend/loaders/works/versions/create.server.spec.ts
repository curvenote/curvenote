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

vi.mock('../create.server.js', () => ({
  getCreateWorkVersionDataFromMyst: vi.fn(),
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

const workRow = { id: 'work-1', versions: [] };

function makeCtx() {
  return {
    user: { id: 'user-1', system_role: null, site_roles: [], work_roles: [], roles: [] },
  } as any;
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
});
