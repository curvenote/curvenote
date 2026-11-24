// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnownJobTypes, scopes } from '@curvenote/scms-core/server';

const DOI = '10.62329/abc12';
const mockLiveDoi = vi.fn();
const mockGetUserById = vi.fn();

vi.mock('../../loaders/sites/submissions/liveDoi.server.js', () => ({
  dbGetSubmissionVersionLiveDoi: (...args: unknown[]) => mockLiveDoi(...args),
  dbGetSubmissionVersionStatuses: async () => [],
}));

vi.mock('../../context.server.js', () => ({
  getUserById: (...args: unknown[]) => mockGetUserById(...args),
}));

const { validateEnqueueLiveDoi } = await import('./validateEnqueueLiveDoi.server.js');
const { setAuthzEnforceForTests } = await import('../../authz/shadow.server.js');

const siteAdmin = { id: 'u', system_role: 'USER', system_scopes: [], site_roles: [] };
// The lock is overridden with system:doi:override-lock, which the ADMIN list holds: the actor
// is an admin as the migrated ADMIN row makes it, not system:admin alone
const systemAdmin = {
  ...siteAdmin,
  system_role: 'ADMIN',
  system_scopes: [scopes.system.admin, scopes.system.doi.overrideLock],
};
const adminWithoutOverride = {
  ...siteAdmin,
  system_role: 'ADMIN',
  system_scopes: [scopes.system.admin],
};

function unpublishJob(submissionVersionId: string) {
  return {
    job_id: 'job-1',
    job_type: KnownJobTypes.UNPUBLISH,
    payload: { submission_version_id: submissionVersionId },
    invoked_by_id: 'u',
  };
}

async function rejection(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('validateEnqueueLiveDoi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLiveDoi.mockResolvedValue(null);
    mockGetUserById.mockResolvedValue(siteAdmin);
  });

  it('refuses an UNPUBLISH job on a version whose submission has a live DOI', async () => {
    mockLiveDoi.mockResolvedValue(DOI);

    const err = await rejection(validateEnqueueLiveDoi(unpublishJob('sv-1')));

    expect((err as Response).status).toBe(409);
    expect(mockLiveDoi).toHaveBeenCalledWith('sv-1');
  });

  it('refuses an UNPUBLISH dependent of another job', async () => {
    mockLiveDoi.mockImplementation(async (id: string) => (id === 'sv-dep' ? DOI : null));

    const err = await rejection(
      validateEnqueueLiveDoi({
        job_id: 'job-1',
        job_type: KnownJobTypes.CHECK,
        payload: {},
        invoked_by_id: 'u',
        dependents: [
          {
            job_id: 'dep-1',
            job_type: KnownJobTypes.UNPUBLISH,
            payload: { submission_version_id: 'sv-dep' },
            trigger_on: 'success',
          },
        ],
      }),
    );

    expect((err as Response).status).toBe(409);
  });

  it('lets an UNPUBLISH job through when the DOI is not live, without looking the user up', async () => {
    await validateEnqueueLiveDoi(unpublishJob('sv-1'));

    expect(mockLiveDoi).toHaveBeenCalledWith('sv-1');
    expect(mockGetUserById).not.toHaveBeenCalled();
  });

  it('lets a system admin enqueue UNPUBLISH on a live DOI', async () => {
    mockLiveDoi.mockResolvedValue(DOI);
    mockGetUserById.mockResolvedValue(systemAdmin);

    await validateEnqueueLiveDoi(unpublishJob('sv-1'));
  });

  it('in general scopes mode, system:doi:override-lock is what lets an admin through', async () => {
    setAuthzEnforceForTests({ general: 'scopes' });
    try {
      mockLiveDoi.mockResolvedValue(DOI);
      mockGetUserById.mockResolvedValue(systemAdmin);
      await validateEnqueueLiveDoi(unpublishJob('sv-1'));
      mockGetUserById.mockResolvedValue(adminWithoutOverride);
      const err = await rejection(validateEnqueueLiveDoi(unpublishJob('sv-1')));
      expect((err as Response).status).toBe(409);
    } finally {
      setAuthzEnforceForTests(null);
    }
  });

  it('looks nothing up for jobs that do not unpublish', async () => {
    await validateEnqueueLiveDoi({
      job_id: 'job-1',
      job_type: KnownJobTypes.PUBLISH,
      payload: { submission_version_id: 'sv-1' },
      invoked_by_id: 'u',
    });

    expect(mockLiveDoi).not.toHaveBeenCalled();
    expect(mockGetUserById).not.toHaveBeenCalled();
  });
});
