// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scopes } from '@curvenote/scms-core/server';
import type { UserWithRolesDBO } from '../db.types.js';

const DOI = '10.62329/abc12';
const mockLiveDoi = vi.fn();
const mockVersions = vi.fn();
const mockGetUserById = vi.fn();

vi.mock('../loaders/sites/submissions/liveDoi.server.js', () => ({
  dbGetSubmissionVersionLiveDoi: (...args: unknown[]) => mockLiveDoi(...args),
  dbGetSubmissionVersionStatuses: (...args: unknown[]) => mockVersions(...args),
}));

vi.mock('../context.server.js', () => ({
  getUserById: (...args: unknown[]) => mockGetUserById(...args),
}));

const { assertLiveDoiAllowsUnpublish, canOverrideLiveDoiLock } =
  await import('./liveDoi.server.js');
const { setAuthzEnforceForTests } = await import('../authz/shadow.server.js');
const { users } = await import('../../testing/index.js');

const siteAdmin = {
  id: 'u',
  system_role: 'USER',
  system_scopes: [],
  site_roles: [],
} as unknown as UserWithRolesDBO;
const systemAdmin = {
  ...siteAdmin,
  system_role: 'ADMIN',
  system_scopes: [scopes.system.admin],
} as UserWithRolesDBO;

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('assertLiveDoiAllowsUnpublish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLiveDoi.mockResolvedValue(null);
    mockVersions.mockResolvedValue([{ id: 'sv-1', status: 'PUBLISHED', transition: null }]);
    mockGetUserById.mockResolvedValue(siteAdmin);
  });

  it('refuses when the submission has a live DOI', async () => {
    mockLiveDoi.mockResolvedValue(DOI);

    const err = await rejection(
      assertLiveDoiAllowsUnpublish({ submissionVersionId: 'sv-1', invokedById: 'u' }),
    );

    expect((err as Response).status).toBe(409);
    expect(mockLiveDoi).toHaveBeenCalledWith('sv-1');
    expect((err as Response).statusText).toContain(DOI);
  });

  it('refuses when nobody is named as the one unpublishing', async () => {
    mockLiveDoi.mockResolvedValue(DOI);

    const err = await rejection(
      assertLiveDoiAllowsUnpublish({ submissionVersionId: 'sv-1', invokedById: undefined }),
    );

    expect((err as Response).status).toBe(409);
  });

  it('lets a system admin through', async () => {
    mockLiveDoi.mockResolvedValue(DOI);
    mockGetUserById.mockResolvedValue(systemAdmin);

    await assertLiveDoiAllowsUnpublish({ submissionVersionId: 'sv-1', invokedById: 'u' });
  });

  it('lets anyone through while another version stays published', async () => {
    mockLiveDoi.mockResolvedValue(DOI);
    mockVersions.mockResolvedValue([
      { id: 'sv-2', status: 'PUBLISHED', transition: null },
      { id: 'sv-1', status: 'PUBLISHED', transition: null },
    ]);

    await assertLiveDoiAllowsUnpublish({ submissionVersionId: 'sv-1', invokedById: 'u' });

    expect(mockVersions).toHaveBeenCalledWith('sv-1');
  });

  it('does not look the user up when the DOI is not live', async () => {
    await assertLiveDoiAllowsUnpublish({ submissionVersionId: 'sv-1', invokedById: 'u' });

    expect(mockGetUserById).not.toHaveBeenCalled();
  });
});

describe('canOverrideLiveDoiLock', () => {
  afterEach(() => setAuthzEnforceForTests(null));

  it('lets only a system admin override the lock', () => {
    expect(canOverrideLiveDoiLock(systemAdmin)).toBe(true);
    expect(canOverrideLiveDoiLock(siteAdmin)).toBe(false);
    expect(canOverrideLiveDoiLock(undefined)).toBe(false);
  });

  // The lock is overridden with system:doi:override-lock, which ADMIN holds
  it('asks for system:doi:override-lock: with general: scopes only its holder overrides the lock', () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    expect(canOverrideLiveDoiLock(users.explicitAdmin())).toBe(true);
    expect(canOverrideLiveDoiLock(users.systemAdminWithout(scopes.system.doi.overrideLock))).toBe(
      false,
    );
    expect(canOverrideLiveDoiLock(systemAdmin)).toBe(false);
    expect(canOverrideLiveDoiLock(siteAdmin)).toBe(false);
  });

  it('in bypass an admin without the scope still overrides it, as today', () => {
    expect(canOverrideLiveDoiLock(users.systemAdminWithout(scopes.system.doi.overrideLock))).toBe(
      true,
    );
  });
});
