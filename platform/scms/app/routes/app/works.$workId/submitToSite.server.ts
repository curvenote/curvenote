import type { Prisma } from '@curvenote/scms-db';
import { sites, userCanSubmitToSite, type userHasScope } from '@curvenote/scms-server';
import {
  defaultCategorizeChoice,
  isFormDraft,
  isUnfinishedVersionStatus,
  type FormTemplate,
  type SiteSubmitScopeExtension,
} from '@curvenote/scms-core';

type UserWithScopes = Parameters<typeof userHasScope>[0];

export type SubmitTargetSite = {
  name: string;
  external: boolean;
  private: boolean;
  restricted: boolean;
};

export type SubmitSiteCollection = {
  id: string;
  open: boolean;
  kindsInCollection: { kind: { id: string } }[];
};

export type SubmitSiteWithCollections = SubmitTargetSite & {
  id: string;
  collections: SubmitSiteCollection[];
  submissionKinds: { id: string }[];
};

export type ExistingSubmissionVersionForSubmit = {
  id: string;
  work_version_id: string;
  status: string;
  metadata?: unknown;
  work_version?: { draft: boolean; work: { _count: { versions: number } } };
};

export type SubmitToSiteActionResult = {
  success: true;
  intent: 'submit-to-site';
  siteName: string;
  submissionVersionId: string;
  alreadySubmitted?: true;
};

type ExistingSubmissionForSubmit = {
  id: string;
  versions: ExistingSubmissionVersionForSubmit[];
};

export type SubmitWorkVersionToSiteContext = {
  canFinishDraft: boolean;
  form: FormTemplate | undefined;
  findExistingSubmission: () => Promise<ExistingSubmissionForSubmit | null>;
};

export type SubmitWorkVersionToSiteDeps = {
  createSubmissionVersion: (submissionId: string) => Promise<{ id: string }>;
  createSubmission: () => Promise<{ id: string }>;
  createDraft: (form: FormTemplate) => Promise<{ id: string }>;
  createDraftOnSubmission: (submissionId: string, form: FormTemplate) => Promise<{ id: string }>;
  reopenDraft: (draft: ExistingSubmissionVersionForSubmit) => Promise<{ id: string }>;
};

export class SubmitToSiteForbiddenError extends Error {
  constructor(siteName: string) {
    super(`Only an owner of this work can submit it to ${siteName}`);
    this.name = 'SubmitToSiteForbiddenError';
  }
}

export class SubmitToSiteConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmitToSiteConfigError';
  }
}

// TEMPORARY(submit-to-site): Remove when per-version submit is supported end-to-end.
export const SUBMIT_TO_SITE_LATEST_VERSION_ONLY_ERROR =
  'Only the latest completed version can be submitted right now. Please contact support if you need to submit an earlier version.';

/** Rejects explicit requests to submit a non-latest completed work version. */
export function getSubmitToSiteLatestVersionPolicyError(
  requestedWorkVersionId: string | undefined,
  latestNonDraftWorkVersionId: string,
): string | null {
  if (!requestedWorkVersionId || requestedWorkVersionId === latestNonDraftWorkVersionId) {
    return null;
  }
  return SUBMIT_TO_SITE_LATEST_VERSION_ONLY_ERROR;
}

/** Stable advisory-lock key for one work submitting to one site. */
export function workSiteSubmitLockKey(workId: string, siteId: string): string {
  return `work-site-submit:${workId}:${siteId}`;
}

/** Pick the submission version for a work version, if any. */
export function findSubmissionVersionForWorkVersion(
  versions: ExistingSubmissionVersionForSubmit[],
  selectedWorkVersionId: string,
): ExistingSubmissionVersionForSubmit | undefined {
  return versions.find((version) => version.work_version_id === selectedWorkVersionId);
}

/** True when this work version is already submitted to the site (finished, not a draft). */
export function isAlreadySubmittedVersion(
  existingVersion: ExistingSubmissionVersionForSubmit | undefined,
  selectedWorkVersionId: string,
): boolean {
  if (!existingVersion || existingVersion.work_version_id !== selectedWorkVersionId) {
    return false;
  }
  return !isUnfinishedVersionStatus(existingVersion.status);
}

export function dbFindSubmissionForSubmit(
  tx: Prisma.TransactionClient,
  workId: string,
  siteId: string,
  workVersionId: string,
) {
  return tx.submission.findFirst({
    where: { work_id: workId, site_id: siteId },
    include: {
      versions: {
        where: { OR: [{ work_version_id: workVersionId }, { status: 'DRAFT' }] },
        orderBy: { date_created: 'desc' },
        select: {
          id: true,
          work_version_id: true,
          status: true,
          metadata: true,
          work_version: { select: sites.submissions.drafts.workVersionLaneSelect },
        },
      },
    },
  });
}

function findFormDraft(
  versions: ExistingSubmissionVersionForSubmit[],
): ExistingSubmissionVersionForSubmit | undefined {
  return versions.find(isFormDraft);
}

function isAddingFiles(draft: ExistingSubmissionVersionForSubmit): boolean {
  if (!draft.work_version) {
    return false;
  }
  return sites.submissions.drafts.workVersionLane(draft.work_version) === 'new-version';
}

export type DraftPermission = Pick<SubmitWorkVersionToSiteContext, 'canFinishDraft' | 'form'>;

export function opensDraftItCannotFinish({ canFinishDraft, form }: DraftPermission): boolean {
  return form !== undefined && !canFinishDraft;
}

function submittedTo(siteName: string, submissionVersionId: string): SubmitToSiteActionResult {
  return { success: true, intent: 'submit-to-site', siteName, submissionVersionId };
}

async function submitOrOpenDraft(
  permission: DraftPermission,
  siteName: string,
  submit: () => Promise<{ id: string }>,
  openDraft: (form: FormTemplate) => Promise<{ id: string }>,
): Promise<SubmitToSiteActionResult> {
  if (opensDraftItCannotFinish(permission)) {
    throw new SubmitToSiteForbiddenError(siteName);
  }
  const created = permission.form ? await openDraft(permission.form) : await submit();
  return submittedTo(siteName, created.id);
}

async function submitToExistingSubmission(
  existingSubmission: ExistingSubmissionForSubmit,
  selectedWorkVersionId: string,
  siteName: string,
  deps: SubmitWorkVersionToSiteDeps,
  permission: DraftPermission,
): Promise<SubmitToSiteActionResult> {
  const existingVersion = findSubmissionVersionForWorkVersion(
    existingSubmission.versions,
    selectedWorkVersionId,
  );
  if (existingVersion && isAlreadySubmittedVersion(existingVersion, selectedWorkVersionId)) {
    return { ...submittedTo(siteName, existingVersion.id), alreadySubmitted: true };
  }
  const formDraft = findFormDraft(existingSubmission.versions);
  if (formDraft) {
    if (!permission.canFinishDraft) {
      throw new SubmitToSiteForbiddenError(siteName);
    }
    if (isAddingFiles(formDraft)) {
      return submittedTo(siteName, formDraft.id);
    }
    const reopened = await deps.reopenDraft(formDraft);
    return submittedTo(siteName, reopened.id);
  }
  return submitOrOpenDraft(
    permission,
    siteName,
    () => deps.createSubmissionVersion(existingSubmission.id),
    (form) => deps.createDraftOnSubmission(existingSubmission.id, form),
  );
}

/**
 * Idempotent submit: reuse an existing submission or create one.
 * Call inside a transaction that holds `pg_advisory_xact_lock` for the work/site pair.
 */
export async function submitWorkVersionToSite(
  submitCtx: SubmitWorkVersionToSiteContext,
  deps: SubmitWorkVersionToSiteDeps,
  selectedWorkVersionId: string,
  siteName: string,
): Promise<SubmitToSiteActionResult> {
  const existingSubmission = await submitCtx.findExistingSubmission();
  if (existingSubmission) {
    return submitToExistingSubmission(
      existingSubmission,
      selectedWorkVersionId,
      siteName,
      deps,
      submitCtx,
    );
  }
  return submitOrOpenDraft(submitCtx, siteName, deps.createSubmission, deps.createDraft);
}

export type CategorizeSite = Pick<SubmitSiteWithCollections, 'collections' | 'submissionKinds'>;

export function siteCategorizeChoice(site: CategorizeSite) {
  const collections = site.collections.map((collection) => ({
    id: collection.id,
    open: collection.open,
    kinds: collection.kindsInCollection.map(({ kind }) => kind),
  }));
  return defaultCategorizeChoice(collections, site.submissionKinds);
}

/** Whether a site can receive a first-time submission for a work (open collection + kind). */
export function canSiteAcceptNewSubmission(site: CategorizeSite): boolean {
  return siteCategorizeChoice(site) !== undefined;
}

export type SubmitToOffer = {
  /** Extensions that may gate an external site through `getSiteSubmitScope`. */
  extensions: SiteSubmitScopeExtension[];
  workSubmittedSiteIds: ReadonlySet<string>;
  refusesCentralSubmit: (siteName: string) => boolean;
  submitsThroughExtension: (siteName: string) => boolean;
};

export function isSiteAvailableForWorkSubmit(
  user: UserWithScopes,
  site: SubmitSiteWithCollections,
  offer: SubmitToOffer,
): boolean {
  if (!userCanSubmitToSite(user, site, offer.extensions)) {
    return false;
  }
  if (offer.refusesCentralSubmit(site.name) && !offer.submitsThroughExtension(site.name)) {
    return false;
  }
  if (offer.workSubmittedSiteIds.has(site.id)) {
    return true;
  }
  return canSiteAcceptNewSubmission(site);
}
