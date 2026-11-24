import { clientHasScope, scopes } from '@curvenote/scms-core';
import type { SubmissionDetailSiteContext, SubmissionDetailSubmission } from './types.js';

export const SUBMISSION_DETAIL_FORM_ACTIONS = {
  setDatePublished: 'set-date-published',
  setCollection: 'set-collection',
  setKind: 'set-kind',
  slugAdd: 'slug-add',
  slugRemove: 'slug-remove',
  slugSetPrimary: 'slug-set-primary',
  tagAssign: 'tag-assign',
  tagRemove: 'tag-remove',
  registerDoi: 'register-doi',
} as const;

const REVALIDATE_AFTER_FAILURE: readonly string[] = [
  SUBMISSION_DETAIL_FORM_ACTIONS.tagAssign,
  SUBMISSION_DETAIL_FORM_ACTIONS.tagRemove,
  SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi,
];

export function revalidatesAfterFailure(
  formAction: FormDataEntryValue | null | undefined,
): boolean {
  return typeof formAction === 'string' && REVALIDATE_AFTER_FAILURE.includes(formAction);
}

export const SUBMISSION_DETAIL_FIELDS = {
  publicationDate: 'publicationDate',
  collection: 'collection',
  kind: 'kind',
  slug: 'slug',
  doi: 'doi',
} as const;

export type SubmissionDetailFieldKey =
  (typeof SUBMISSION_DETAIL_FIELDS)[keyof typeof SUBMISSION_DETAIL_FIELDS];

export type SubmissionDetailEditableFieldKey = Exclude<SubmissionDetailFieldKey, 'doi'>;

export type StatusBanner =
  | {
      kind: 'published';
      dateCreated: string;
      href: string;
    }
  | {
      kind: 'preview';
      dateCreated: string;
      status: string;
      statusLabel: string;
      href: string;
    };

type StatusBannerInput = {
  baseUrl?: string;
  signature: string;
  activeVersion: {
    id: string;
    date_created: string;
    status: string;
  };
  activeStatusLabel: string;
  hasActiveNotPublished: boolean;
  publishedVersion?: {
    id: string;
    date_created: string;
    site_work: { id: string };
  };
  submissionSlug?: string;
};

export function versionCountLabel(count: number): string {
  return count === 1 ? '1 version' : `${count} versions`;
}

export function emptyDetailValue(): string {
  return 'Not assigned';
}

export function getVisibleDetailFields(): SubmissionDetailFieldKey[] {
  return [
    SUBMISSION_DETAIL_FIELDS.publicationDate,
    SUBMISSION_DETAIL_FIELDS.collection,
    SUBMISSION_DETAIL_FIELDS.kind,
    SUBMISSION_DETAIL_FIELDS.slug,
    SUBMISSION_DETAIL_FIELDS.doi,
  ];
}

export function getEditableFields(canUpdate: boolean): SubmissionDetailEditableFieldKey[] {
  if (!canUpdate) return [];
  return [
    SUBMISSION_DETAIL_FIELDS.publicationDate,
    SUBMISSION_DETAIL_FIELDS.collection,
    SUBMISSION_DETAIL_FIELDS.kind,
    SUBMISSION_DETAIL_FIELDS.slug,
  ];
}

export function getStatusBanners({
  baseUrl,
  signature,
  activeVersion,
  activeStatusLabel,
  hasActiveNotPublished,
  publishedVersion,
  submissionSlug,
}: StatusBannerInput): StatusBanner[] {
  const banners: StatusBanner[] = [];

  if (publishedVersion) {
    banners.push({
      kind: 'published',
      dateCreated: publishedVersion.date_created,
      href: `${baseUrl}/articles/${submissionSlug ?? publishedVersion.site_work.id}`,
    });
  }

  if (hasActiveNotPublished) {
    banners.push({
      kind: 'preview',
      dateCreated: activeVersion.date_created,
      status: activeVersion.status,
      statusLabel: activeStatusLabel,
      href: `${baseUrl}/previews/${activeVersion.id}?preview=${signature}`,
    });
  }

  return banners;
}

type RegisterDoiDialogInput = {
  baseUrl: string | undefined;
  site: Pick<SubmissionDetailSiteContext, 'name' | 'title'>;
  submission: Pick<
    SubmissionDetailSubmission,
    'id' | 'slug' | 'published_version_id' | 'active_version_id'
  >;
  submissionVersions: { id: string; site_work: { id: string } }[];
  userScopes: string[];
  /** The user DTO's admin_bypass: the server is in bypass mode and the user an admin. */
  adminBypass?: boolean;
  /** The user DTO's site_mode: how a question about one site is answered. */
  siteMode?: 'bypass' | 'scopes';
};

export type RegisterDoiDialogDetails = {
  /** Public URL of the published work, where the DOI will point. */
  resolvesTo: string;
  siteTitle: string;
  /** DOI Registration page; only for people who can configure it. */
  setupUrl?: string;
};

/** What the Register DOI dialog shows, the same from the DOI row and the page header. */
export function registerDoiDialogDetails({
  baseUrl,
  site,
  submission,
  submissionVersions,
  userScopes,
  adminBypass,
  siteMode,
}: RegisterDoiDialogInput): RegisterDoiDialogDetails {
  const work =
    submissionVersions.find((version) => version.id === submission.published_version_id) ??
    submissionVersions.find((version) => version.id === submission.active_version_id) ??
    submissionVersions[0];
  // Same gate as the DOI Registration menu item and page: both scopes, by clientHasScope
  const user = { scopes: userScopes, admin_bypass: adminBypass, site_mode: siteMode };
  const canOpenDoiSetup =
    clientHasScope(user, scopes.site.doi.configure, { siteName: site.name }) &&
    clientHasScope(user, scopes.app.sites.doi.feature, { siteName: site.name });
  return {
    resolvesTo: `${baseUrl}/articles/${submission.slug ?? work.site_work.id}`,
    siteTitle: site.title || site.name,
    setupUrl: canOpenDoiSetup
      ? `/app/sites/${site.name}/doi?submission=${submission.id}`
      : undefined,
  };
}
