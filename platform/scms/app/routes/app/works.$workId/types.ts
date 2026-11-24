import type { dbGetSubmission, WorkVersionWithSubmissionVersions } from './db.server';
import type { LicenseDisplay, WorkVersionClientMetadata } from './metadata.server';
import type { WorkVersionContentKindCount } from './contentKinds';

export type SubmissionWithSiteAndCollection = NonNullable<
  Awaited<ReturnType<typeof dbGetSubmission>>
>;

export type { WorkVersionWithSubmissionVersions };

/** Parent loader serializes versions with signed file metadata only (extension markers use timeline descriptors). */
export type WorkVersionForDetailsClient = WorkVersionWithSubmissionVersions & {
  metadata?: WorkVersionClientMetadata;
};

export type WorkVersionContentCardData = {
  title: string;
  authors: string[];
  author_details?: unknown[];
  /** Resolved DOI (version ?? work) for display */
  doi?: string | null;
  license: LicenseDisplay | null;
  /** What the version holds (MyST package, PDF, Word, images…), one entry per kind. */
  contentKinds: WorkVersionContentKindCount[];
};

export type SubmitToVenueSite = {
  name: string;
  title: string;
  description: string | null;
  logo?: string;
  logo_dark?: string;
  alreadySubmitted: boolean;
};

export type SubmitToVenue = {
  version: { id: string; number: number } | null;
  sites: SubmitToVenueSite[];
};

export type SubmissionWithVersionsAndSite =
  WorkVersionWithSubmissionVersions['submissionVersions'][number]['submission'] & {
    versions: WorkVersionWithSubmissionVersions['submissionVersions'];
  };

export type OpenFormDraft = {
  submissionVersionId: string;
  site: { name: string; title: string; metadata: unknown };
};
