/** Values of `SiteDoiConfig.mode`. CURVENOTE_PREFIX sites share Curvenote's prefix and role. */
export const SITE_DOI_CONFIG_MODE = {
  CURVENOTE_PREFIX: 'CURVENOTE_PREFIX',
  CUSTOM_PREFIX: 'CUSTOM_PREFIX',
} as const;

export type SiteDoiConfigMode = (typeof SITE_DOI_CONFIG_MODE)[keyof typeof SITE_DOI_CONFIG_MODE];

/**
 * Values of `SiteDoiConfig.status`. Stored as a string column, like `SubmissionVersion.status`.
 * A failed deposit, a Crossref 401 included, is that registration's failure and leaves the site
 * ACTIVE.
 */
export const SITE_DOI_CONFIG_STATUS = {
  PENDING_ROLE: 'PENDING_ROLE',
  ACTIVE: 'ACTIVE',
} as const;

export type SiteDoiConfigStatus =
  (typeof SITE_DOI_CONFIG_STATUS)[keyof typeof SITE_DOI_CONFIG_STATUS];

/**
 * Values of `SubmissionKind.doi_content_type`: what a kind's DOIs are registered as, in Curvenote's
 * own terms. Each registration agency's deposit mapper translates them into its vocabulary.
 */
export const DOI_CONTENT_TYPE = {
  PREPRINT: 'PREPRINT',
  JOURNAL_ARTICLE: 'JOURNAL_ARTICLE',
} as const;

export type DoiContentType = (typeof DOI_CONTENT_TYPE)[keyof typeof DOI_CONTENT_TYPE];

/**
 * Narrows a stored `doi_content_type`. Anything else, such as a value this build does not know,
 * reads as not eligible.
 */
export function isDoiContentType(value: unknown): value is DoiContentType {
  return (Object.values(DOI_CONTENT_TYPE) as unknown[]).includes(value);
}

export const DOI_CONTENT_TYPE_LABELS: Record<DoiContentType, string> = {
  PREPRINT: 'Preprint',
  JOURNAL_ARTICLE: 'Journal Article',
};

/** Values of `SiteDoiAuthor.type`: how an author without an ORCID is registered. */
export const DOI_AUTHOR_TYPE = {
  PERSON: 'PERSON',
  ORGANIZATION: 'ORGANIZATION',
} as const;

export type DoiAuthorType = (typeof DOI_AUTHOR_TYPE)[keyof typeof DOI_AUTHOR_TYPE];

export const DOI_AUTHOR_TYPE_LABELS: Record<DoiAuthorType, string> = {
  PERSON: 'Person',
  ORGANIZATION: 'Organization',
};

export function isDoiAuthorType(value: unknown): value is DoiAuthorType {
  return (Object.values(DOI_AUTHOR_TYPE) as unknown[]).includes(value);
}
