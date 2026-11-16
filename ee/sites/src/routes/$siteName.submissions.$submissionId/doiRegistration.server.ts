import { DOI_DEPOSIT_STATUS, DOI_REGISTRATION_STATUS } from '@curvenote/scms-core';
import { getPrismaClient } from '@curvenote/scms-server';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import { kindLacksDois } from '../../backend/doi/contentTypes.js';
import { doiOrgHasDoi } from '../../backend/doi/doiOrg.server.js';
import { describeDoiFailure } from '../../backend/registration/failure.js';
import type { DoiRegistrationView, DoiRowState } from './types.js';

const DOI_ORG_WAIT_MS = 30 * 60_000;

async function isDoiOrgPending(doi: string, registeredAt: string | null): Promise<boolean> {
  if (registeredAt === null) {
    return false;
  }
  if (Date.now() - new Date(registeredAt).getTime() >= DOI_ORG_WAIT_MS) {
    return false;
  }
  const known = await doiOrgHasDoi(doi);
  return !known;
}

/**
 * The DOI row's state, from the registration and its latest attempt. Scoped to the site because the
 * submission id can come from a URL. Any other status (a legacy DRAFT) leaves the Register button.
 */
export async function loadDoiRegistrationView(
  siteId: string,
  submissionId: string,
): Promise<DoiRegistrationView | null> {
  const prisma = await getPrismaClient();
  const row = await prisma.doiRegistration.findFirst({
    where: { submission_id: submissionId, site_id: siteId },
    select: {
      status: true,
      doi: true,
      registered_at: true,
      attempts: {
        orderBy: { date_created: 'desc' },
        take: 1,
        select: { status: true, error: true, warning: true },
      },
      _count: { select: { attempts: { where: { status: DOI_DEPOSIT_STATUS.FAILED } } } },
    },
  });
  if (!row) {
    return null;
  }
  const latest = row.attempts[0];
  switch (row.status) {
    case DOI_REGISTRATION_STATUS.SUBMITTING:
      return {
        status: 'SUBMITTING',
        doi: row.doi,
        phase: latest?.status === DOI_DEPOSIT_STATUS.QUEUED ? 'waiting' : 'sending',
        retried: row._count.attempts > 0,
      };
    case DOI_REGISTRATION_STATUS.FAILED:
      return { status: 'FAILED', doi: row.doi, reason: describeDoiFailure(latest?.error ?? null) };
    case DOI_REGISTRATION_STATUS.REGISTERED: {
      const doiOrgPending = await isDoiOrgPending(row.doi, row.registered_at);
      return {
        status: 'REGISTERED',
        doi: row.doi,
        warning: latest?.warning ?? undefined,
        doiOrgPending,
      };
    }
    default:
      return null;
  }
}

type DoiAccessInput = {
  canSeeDoi: boolean;
  canRegister: boolean;
  sitePrivate: boolean;
};

export function doiRegistrationAccess({ canSeeDoi, canRegister, sitePrivate }: DoiAccessInput) {
  const offered = canSeeDoi && !sitePrivate;
  return { offered, canRegister: offered && canRegister };
}

type LiveDoiLockInput = {
  liveDoi: string | null;
  canSeeDoi: boolean;
  canOverrideDoiLock: boolean;
};

export function liveDoiLock({ liveDoi, canSeeDoi, canOverrideDoiLock }: LiveDoiLockInput) {
  return {
    unpublishLocked: liveDoi !== null && !canOverrideDoiLock,
    liveDoi: canSeeDoi ? liveDoi : null,
  };
}

type DoiRowSources = {
  /** The DOI the rest of the page shows for the active version (`resolveSiteWorkDoi`). */
  doi: string | undefined;
  registration: DoiRegistrationView | null;
  /** Null when the viewer can't see DOI registration. */
  startReadiness: (() => Promise<DoiReadiness>) | null;
};

/**
 * The one place that decides what the DOI row shows. A registration wins over the DOI, so a
 * registered one keeps its warning; the exception is a failed registration of a work that resolves
 * to a DOI of its own, where Retry would be refused and the page already shows that DOI.
 */
export function doiRowState({ doi, registration, startReadiness }: DoiRowSources): DoiRowState {
  if (registration && !(registration.status === 'FAILED' && doi)) {
    if (registration.status === 'FAILED' && startReadiness) {
      return { kind: 'registration', registration, retryReadiness: startReadiness() };
    }
    return { kind: 'registration', registration };
  }
  if (doi) {
    return { kind: 'doi', doi };
  }
  if (startReadiness) {
    return { kind: 'register', readiness: startReadiness() };
  }
  return { kind: 'none' };
}

type KindWithoutDoisInput = {
  row: DoiRowState;
  doiSetupStatus: string | null;
  kindDoiContentType: string | null;
};

/** The Kind row's note, only while the DOI row offers Register: a submission with a DOI needs none. */
export function kindWithoutDois({
  row,
  doiSetupStatus,
  kindDoiContentType,
}: KindWithoutDoisInput): boolean {
  return row.kind === 'register' && kindLacksDois({ doiSetupStatus, kindDoiContentType });
}
