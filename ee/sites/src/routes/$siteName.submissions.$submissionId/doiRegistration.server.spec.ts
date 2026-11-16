// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  prisma: { doiRegistration: { findFirst: vi.fn() } },
  doiOrgHasDoi: vi.fn(),
}));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: async () => server.prisma }));
vi.mock('../../backend/doi/doiOrg.server.js', () => ({ doiOrgHasDoi: server.doiOrgHasDoi }));

import { describeDoiFailure } from '../../backend/registration/failure.js';
import {
  doiRegistrationAccess,
  doiRowState,
  kindWithoutDois,
  liveDoiLock,
  loadDoiRegistrationView,
} from './doiRegistration.server.js';
import type { DoiRegistrationView, DoiRowState } from './types.js';

type Attempt = { status: string; error: string | null; warning: string | null };

function registration(status: string, attempts: Attempt[], failedAttempts = 0) {
  return {
    status,
    doi: 'd',
    registered_at: null as string | null,
    attempts,
    _count: { attempts: failedAttempts },
  };
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const attempt = (status: string, extra: Partial<Attempt> = {}): Attempt => ({
  status,
  error: null,
  warning: null,
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadDoiRegistrationView', () => {
  it('looks the registration up within the site', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(null);
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toBeNull();
    expect(server.prisma.doiRegistration.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { submission_id: 'sub-1', site_id: 'site-a' } }),
    );
  });

  it('is sending while the latest attempt is PENDING', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('SUBMITTING', [attempt('PENDING')]),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toEqual({
      status: 'SUBMITTING',
      doi: 'd',
      phase: 'sending',
      retried: false,
    });
  });

  it('is waiting for Crossref once the latest attempt is QUEUED', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('SUBMITTING', [attempt('QUEUED')]),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toMatchObject({ phase: 'waiting' });
  });

  it('uses the latest attempt and marks a retry after a failed one', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('SUBMITTING', [attempt('PENDING')], 1),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toEqual({
      status: 'SUBMITTING',
      doi: 'd',
      phase: 'sending',
      retried: true,
    });
    expect(server.prisma.doiRegistration.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          attempts: expect.objectContaining({ orderBy: { date_created: 'desc' }, take: 1 }),
        }),
      }),
    );
  });

  it('describes why a registration failed, from its latest attempt', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('FAILED', [attempt('FAILED', { error: 'no_result_after_horizon' })], 1),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toEqual({
      status: 'FAILED',
      doi: 'd',
      reason: describeDoiFailure('no_result_after_horizon'),
    });
  });

  it('carries Crossref warning on a registered DOI', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('REGISTERED', [attempt('SUCCEEDED', { warning: 'Added with conflict' })]),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toEqual({
      status: 'REGISTERED',
      doi: 'd',
      warning: 'Added with conflict',
      doiOrgPending: false,
    });
  });

  it('has no warning on a clean registration', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(
      registration('REGISTERED', [attempt('SUCCEEDED')]),
    );
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toEqual({
      status: 'REGISTERED',
      doi: 'd',
      doiOrgPending: false,
    });
    expect(server.doiOrgHasDoi).not.toHaveBeenCalled();
  });

  describe('within 30 minutes of Crossref confirming it', () => {
    const registeredAt = (minutes: number) => ({
      ...registration('REGISTERED', [attempt('SUCCEEDED')]),
      registered_at: minutesAgo(minutes),
    });

    it('is pending while doi.org does not know the DOI', async () => {
      server.prisma.doiRegistration.findFirst.mockResolvedValue(registeredAt(29));
      server.doiOrgHasDoi.mockResolvedValue(false);
      expect(await loadDoiRegistrationView('site-a', 'sub-1')).toMatchObject({
        doiOrgPending: true,
      });
      expect(server.doiOrgHasDoi).toHaveBeenCalledWith('d');
    });

    it('is not pending once doi.org knows the DOI', async () => {
      server.prisma.doiRegistration.findFirst.mockResolvedValue(registeredAt(29));
      server.doiOrgHasDoi.mockResolvedValue(true);
      expect(await loadDoiRegistrationView('site-a', 'sub-1')).toMatchObject({
        doiOrgPending: false,
      });
    });

    it('stops asking doi.org after 30 minutes', async () => {
      server.prisma.doiRegistration.findFirst.mockResolvedValue(registeredAt(31));
      expect(await loadDoiRegistrationView('site-a', 'sub-1')).toMatchObject({
        doiOrgPending: false,
      });
      expect(server.doiOrgHasDoi).not.toHaveBeenCalled();
    });
  });

  it('treats a legacy DRAFT row as no registration', async () => {
    server.prisma.doiRegistration.findFirst.mockResolvedValue(registration('DRAFT', []));
    expect(await loadDoiRegistrationView('site-a', 'sub-1')).toBeNull();
  });
});

describe('doiRowState', () => {
  const workDoi = '10.5555/abc';
  const failed: DoiRegistrationView = { status: 'FAILED', doi: 'd', reason: { summary: 'x' } };
  const registered: DoiRegistrationView = { status: 'REGISTERED', doi: 'd', warning: 'w' };
  const startReadiness = vi.fn(() => Promise.resolve({ ready: true } as never));

  it('shows the registration, even when a DOI resolves, so a warning is not lost', () => {
    expect(doiRowState({ doi: 'd', registration: registered, startReadiness })).toEqual({
      kind: 'registration',
      registration: registered,
    });
    expect(startReadiness).not.toHaveBeenCalled();
  });

  it("shows the work's own DOI instead of a failed registration, whose Retry would be refused", () => {
    expect(doiRowState({ doi: workDoi, registration: failed, startReadiness })).toEqual({
      kind: 'doi',
      doi: workDoi,
    });
  });

  it('shows a failed registration when no DOI resolves, with the check Retry needs', () => {
    const state = doiRowState({ doi: undefined, registration: failed, startReadiness });
    expect(state).toEqual({
      kind: 'registration',
      registration: failed,
      retryReadiness: expect.any(Promise),
    });
    expect(startReadiness).toHaveBeenCalledTimes(1);
  });

  it('shows a failed registration without a check for someone who is not offered Register', () => {
    expect(doiRowState({ doi: undefined, registration: failed, startReadiness: null })).toEqual({
      kind: 'registration',
      registration: failed,
    });
  });

  it('shows the DOI without starting the readiness check', () => {
    expect(doiRowState({ doi: workDoi, registration: null, startReadiness })).toEqual({
      kind: 'doi',
      doi: workDoi,
    });
    expect(startReadiness).not.toHaveBeenCalled();
  });

  it('offers Register, with the readiness check started, when there is nothing to show yet', () => {
    const state = doiRowState({ doi: undefined, registration: null, startReadiness });
    expect(state.kind).toBe('register');
    expect(startReadiness).toHaveBeenCalledTimes(1);
  });

  it('shows nothing to a viewer who cannot see DOI registration', () => {
    expect(doiRowState({ doi: undefined, registration: null, startReadiness: null })).toEqual({
      kind: 'none',
    });
  });
});

describe('kindWithoutDois', () => {
  const offersRegister: DoiRowState = {
    kind: 'register',
    readiness: Promise.resolve({ kind: 'unavailable' }),
  };
  const post = { row: offersRegister, doiSetupStatus: 'ACTIVE', kindDoiContentType: null };

  it("says the kind doesn't get DOIs while the row offers Register", () => {
    expect(kindWithoutDois(post)).toBe(true);
  });

  it('says nothing once the submission has a DOI', () => {
    expect(kindWithoutDois({ ...post, row: { kind: 'doi', doi: '10.62329/kauy5558' } })).toBe(
      false,
    );
  });

  it('says nothing while the row shows a registration', () => {
    const registered: DoiRegistrationView = { status: 'REGISTERED', doi: '10.62329/kauy5558' };
    expect(
      kindWithoutDois({ ...post, row: { kind: 'registration', registration: registered } }),
    ).toBe(false);
  });

  it('says nothing for a kind that gets DOIs', () => {
    expect(kindWithoutDois({ ...post, kindDoiContentType: 'PREPRINT' })).toBe(false);
  });
});

describe('doiRegistrationAccess', () => {
  it('offers registration to a site admin who can see DOIs on a public Site', () => {
    expect(
      doiRegistrationAccess({ canSeeDoi: true, canRegister: true, sitePrivate: false }),
    ).toEqual({ offered: true, canRegister: true });
  });

  it('offers registration to a member without letting them register', () => {
    expect(
      doiRegistrationAccess({ canSeeDoi: true, canRegister: false, sitePrivate: false }),
    ).toEqual({ offered: true, canRegister: false });
  });

  it('neither offers registration nor allows Register or Retry on a private Site', () => {
    expect(
      doiRegistrationAccess({ canSeeDoi: true, canRegister: true, sitePrivate: true }),
    ).toEqual({ offered: false, canRegister: false });
  });

  it('offers nothing to a viewer who cannot see DOIs', () => {
    expect(
      doiRegistrationAccess({ canSeeDoi: false, canRegister: true, sitePrivate: false }),
    ).toEqual({ offered: false, canRegister: false });
  });
});

describe('liveDoiLock', () => {
  const doi = '10.62329/abc12';

  it('locks unpublish without naming the DOI to a viewer who cannot see DOIs', () => {
    expect(liveDoiLock({ liveDoi: doi, canSeeDoi: false, canOverrideDoiLock: false })).toEqual({
      unpublishLocked: true,
      liveDoi: null,
    });
  });

  it('locks unpublish and names the DOI to a viewer who can see DOIs', () => {
    expect(liveDoiLock({ liveDoi: doi, canSeeDoi: true, canOverrideDoiLock: false })).toEqual({
      unpublishLocked: true,
      liveDoi: doi,
    });
  });

  it('leaves unpublish open to a system admin and names the DOI for the warning', () => {
    expect(liveDoiLock({ liveDoi: doi, canSeeDoi: true, canOverrideDoiLock: true })).toEqual({
      unpublishLocked: false,
      liveDoi: doi,
    });
  });

  it('locks nothing without a live DOI', () => {
    expect(liveDoiLock({ liveDoi: null, canSeeDoi: true, canOverrideDoiLock: false })).toEqual({
      unpublishLocked: false,
      liveDoi: null,
    });
  });
});
