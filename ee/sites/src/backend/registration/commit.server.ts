import { uuidv7 } from 'uuidv7';
import {
  DOI_CONTENT_TYPE,
  DOI_DEPOSIT_STATUS,
  DOI_REGISTRATION_STATUS,
  SITE_DOI_CONFIG_STATUS,
  isDoiContentType,
} from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import type { DepositJournal, DepositTarget } from '../deposit/types.js';
import { SITE_DOI_CONTAINER_TYPE } from '../doi/types.js';
import type { DoiTx } from '../doi/types.js';
import { kindTitle } from '../kinds.utils.js';
import { insertJobRow } from '../jobs/schedule.server.js';
import { writeRegistrationActivity } from './activity.server.js';
import * as errors from './errors.js';
import type { RegistrationFailure } from './errors.js';
import { DoiJobTypes } from '../jobs/names.js';

/** What the write transaction needs, decided before assembly. */
export type Plan = {
  siteId: string;
  submissionId: string;
  versionId: string;
  prefix: string;
  doi: string;
  /** The Kind's DOI content type when the DOI was chosen. */
  contentType: DoiContentType | null;
  /** Set on a FAILED retry: the row to flip back to SUBMITTING, matched on its current doi. */
  retry?: { id: string; doi: string };
};

export const PUBLISHED = 'PUBLISHED';

export function isUnpublishing(versions: { transition: unknown }[]) {
  return versions.some((v) => v.transition !== null);
}

/** Bumping occ with ACTIVE in the WHERE serializes against unlink-role / reset, which bump it too. */
async function lockActiveSite(tx: DoiTx, siteId: string) {
  const { count } = await tx.siteDoiConfig.updateMany({
    where: { site_id: siteId, status: SITE_DOI_CONFIG_STATUS.ACTIVE },
    data: { occ: { increment: 1 } },
  });
  return count === 1;
}

/**
 * Fails when the journal's title, DOI or ISSNs changed since the XML was built (what Crossref
 * matches every deposit against), and holds the journal's row lock until commit, so a journal
 * edit or removal running at the same time waits and then sees this registration.
 */
async function lockJournal(tx: DoiTx, siteId: string, journal: DepositJournal) {
  const { count } = await tx.siteDoiContainer.updateMany({
    where: {
      site_id: siteId,
      type: SITE_DOI_CONTAINER_TYPE.JOURNAL,
      title: journal.title,
      doi: journal.doi ?? null,
      issn_electronic: journal.issnElectronic ?? null,
      issn_print: journal.issnPrint ?? null,
    },
    data: { date_modified: new Date().toISOString() },
  });
  return count === 1;
}

type CommitInput = {
  plan: Plan;
  depositId: string;
  xmlPath: string;
  /** What the XML at `xmlPath` registers the DOI as. */
  target: DepositTarget;
  userId: string;
};

/** The only write: registration SUBMITTING, attempt PENDING, job row and activity together. */
export async function commitStart(
  tx: DoiTx,
  { plan, depositId, xmlPath, target, userId }: CommitInput,
): Promise<{ registrationId: string; jobId: string } | RegistrationFailure> {
  if (!(await lockActiveSite(tx, plan.siteId))) {
    return errors.NOT_ACTIVE;
  }
  const site = await tx.siteDoiConfig.findUnique({
    where: { site_id: plan.siteId },
    select: { prefix: true, site: { select: { private: true } } },
  });
  if (!site || site.prefix !== plan.prefix) {
    return errors.PREFIX_CHANGED;
  }
  if (site.site.private) {
    return errors.SITE_PRIVATE;
  }
  // The kind and the published versions are read again: the kind's mapping may have changed, or an
  // unpublish started, while the deposit was assembled.
  const submission = await tx.submission.findUnique({
    where: { id: plan.submissionId },
    select: {
      kind: { select: { name: true, content: true, doi_content_type: true } },
      versions: { where: { status: PUBLISHED }, select: { transition: true } },
    },
  });
  if (!submission) {
    return errors.NOT_FOUND;
  }
  if (isUnpublishing(submission.versions)) {
    return errors.UNPUBLISH_IN_PROGRESS;
  }
  if (!isDoiContentType(submission.kind.doi_content_type)) {
    return errors.kindNotEligible(kindTitle(submission.kind));
  }
  const { contentType } = target;
  if (submission.kind.doi_content_type !== contentType || plan.contentType !== contentType) {
    return errors.KIND_CHANGED;
  }
  if (
    target.contentType === DOI_CONTENT_TYPE.JOURNAL_ARTICLE &&
    !(await lockJournal(tx, plan.siteId, target.journal))
  ) {
    return errors.JOURNAL_CHANGED;
  }
  const now = new Date().toISOString();
  let registrationId: string;
  if (plan.retry) {
    // DRAFT is the column default and nothing here writes it; a row left in it retries like FAILED.
    const { count } = await tx.doiRegistration.updateMany({
      where: {
        id: plan.retry.id,
        doi: plan.retry.doi,
        status: { in: [DOI_REGISTRATION_STATUS.FAILED, DOI_REGISTRATION_STATUS.DRAFT] },
      },
      data: {
        status: DOI_REGISTRATION_STATUS.SUBMITTING,
        doi: plan.doi,
        prefix: plan.prefix,
        content_type: contentType,
        date_modified: now,
        occ: { increment: 1 },
      },
    });
    if (count !== 1) {
      return errors.IN_PROGRESS;
    }
    registrationId = plan.retry.id;
  } else {
    const created = await tx.doiRegistration.create({
      data: {
        id: uuidv7(),
        date_created: now,
        date_modified: now,
        submission_id: plan.submissionId,
        site_id: plan.siteId,
        doi: plan.doi,
        prefix: plan.prefix,
        content_type: contentType,
        status: DOI_REGISTRATION_STATUS.SUBMITTING,
        created_by_id: userId,
      },
      select: { id: true },
    });
    registrationId = created.id;
  }
  const job = await insertJobRow(tx, {
    jobType: DoiJobTypes.CROSSREF_DEPOSIT,
    payload: { depositId, siteId: plan.siteId, attempt: 1 },
    invokedById: userId,
  });
  await tx.doiDeposit.create({
    data: {
      id: depositId,
      date_created: now,
      date_modified: now,
      registration_id: registrationId,
      submission_version_id: plan.versionId,
      file_name: `${depositId}.xml`,
      doi_batch_id: depositId,
      xml_path: xmlPath,
      status: DOI_DEPOSIT_STATUS.PENDING,
      job_id: job.jobId,
      created_by_id: userId,
    },
    select: { id: true },
  });
  await writeRegistrationActivity(tx, {
    type: 'DOI_REGISTRATION_STARTED',
    siteId: plan.siteId,
    submissionId: plan.submissionId,
    submissionVersionId: plan.versionId,
    userId,
    data: { doi: plan.doi, depositId },
  });
  return { registrationId, jobId: job.jobId };
}
