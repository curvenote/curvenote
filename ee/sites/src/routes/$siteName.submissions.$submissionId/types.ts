import type { TagDTO } from '@curvenote/common';
import type { WorkflowTransition } from '@curvenote/scms-core';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import type { DoiFailureReason } from '../../backend/registration/failure.js';
import type { SiteLayoutSite } from '../$siteName/layout.format.server.js';

/** Site fields for submission detail chrome and preview URLs. */
export type SubmissionDetailSiteContext = SiteLayoutSite & { id: string };

export type SubmissionDetailKind = {
  id: string;
  name: string;
  content: { title?: string; [key: string]: unknown };
};

export type SubmissionDetailCollection = {
  id: string;
  name: string;
  workflow: string;
  content: { title?: string; name?: string; [key: string]: unknown };
};

export type SubmissionDetailSiteWork = {
  id: string;
  version_id: string;
  title: string;
  description?: string;
  authors: { name: string }[];
  doi?: string;
  key?: string;
  links: {
    thumbnail?: string;
    build?: string;
  };
};

export type SubmissionDetailVersion = {
  id: string;
  date_created: string;
  date_published?: string;
  status: string;
  tags?: string[];
  transition?: WorkflowTransition;
  submitted_by: { id: string; name: string };
  site_work: SubmissionDetailSiteWork;
  links: { build?: string };
};

export type SubmissionDetailJobFailure = {
  error: string;
  job_id?: string;
  job_type?: string;
  build_url?: string;
};

export type SubmissionDetailActivity = {
  id: string;
  date_created: string;
  activity_by: { name: string };
  activity_type: string;
  status?: string;
  kind?: string;
  submission_version?: { id: string; date_created: string };
  work_version?: { id: string; date_created: string };
  date_published?: string;
  job_failure?: SubmissionDetailJobFailure;
  tag_change?: { label: string; action: 'added' | 'removed' };
  /** `reason` is readable, `detail` is Crossref's own words, `warning` is a registration's warning. */
  doi_registration?: { doi: string; reason?: string; detail?: string; warning?: string };
};

export type SubmissionDetailSubmission = {
  id: string;
  date_created: string;
  date_published?: string;
  slug?: string;
  /** Editorial tags. Not the version tags on SubmissionDetailVersion.tags. */
  tags: TagDTO[];
  kind: SubmissionDetailKind;
  collection: SubmissionDetailCollection;
  submitted_by: { id: string; name: string };
  active_version_id?: string;
  published_version_id?: string;
  retracted_version_id?: string;
  activity: SubmissionDetailActivity[];
};

export type SubmissionEditorKind = {
  id: string;
  name: string;
  content: { title?: string; [key: string]: unknown };
  default: boolean;
};

/** Collection + kinds for collection/kind pickers — no submission counts or API links. */
export type SubmissionEditorCollection = {
  id: string;
  name: string;
  content: { title?: string; name?: string; [key: string]: unknown };
  kinds: SubmissionEditorKind[];
};

/** Slug rows for the slug editor (not API SlugDTO). */
export type SubmissionDetailSlugRow = {
  id: string;
  slug: string;
  primary: boolean;
  date_created: string;
  date_modified: string;
};

export type SiteAppData = {
  magicLinksEnabled?: boolean;
};

/** Site fields for magic links UI — not public SiteDTO. */
export type SiteWithAppData = {
  id: string;
  name: string;
  title: string;
  description: string | null;
  private: boolean;
  restricted: boolean;
  data: SiteAppData | null;
};

/** The submission's DOI registration, shaped for the detail page's DOI row states. */
export type DoiRegistrationView =
  | {
      status: 'SUBMITTING';
      doi: string;
      /** `sending`: the deposit is not with Crossref yet. `waiting`: Crossref has it. */
      phase: 'sending' | 'waiting';
      /** In progress again after a failed attempt ("Resubmitting…"). */
      retried: boolean;
    }
  | { status: 'FAILED'; doi: string; reason: DoiFailureReason }
  | {
      status: 'REGISTERED';
      doi: string;
      warning?: string;
      /** doi.org doesn't resolve the DOI yet, so the row links to the article instead. */
      doiOrgPending: boolean;
    };

/** What the DOI row shows. The loader picks exactly one, so the row never weighs one against another. */
export type DoiRowState =
  | {
      kind: 'registration';
      registration: DoiRegistrationView;
      /** Failed only: whether Retry must first ask for author types. Streamed like `register`. */
      retryReadiness?: Promise<DoiReadiness>;
    }
  | { kind: 'doi'; doi: string }
  /** Streamed, not awaited: the readiness check reads the CDN. */
  | { kind: 'register'; readiness: Promise<DoiReadiness> }
  | { kind: 'none' };

export type MagicLinkWithAccessCount = {
  id: string;
  date_created: string;
  date_modified: string;
  created_by_id: string;
  type: string;
  data: unknown;
  expiry: string | null;
  revoked: boolean;
  access_limit: number | null;
  access_count: number;
};
