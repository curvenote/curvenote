import { doi } from 'doi-utils';

/**
 * Relations between works (`WorkRelation` rows), in Crossref's vocabulary.
 *
 * Only the forward term is stored (`isReviewOf`), with the edge running from the review to what it
 * reviews. The inverse (`hasReview`) is how the edge reads from the other end; it is never stored,
 * so the two can't drift apart. DataCite equivalents are for export: some Crossref terms
 * (`isReplyTo`, `isCommentOn`) have none.
 *
 * Crossref: https://www.crossref.org/documentation/schema-library/markup-guide-metadata-segments/relationships/
 * DataCite: https://datacite-metadata-schema.readthedocs.io/en/4.6/appendices/appendix-1/relationType/
 */

export type WorkRelationTypeDefinition = {
  /** Crossref's term for the same edge read from the target. */
  inverse: string;
  /** How the edge reads from the work it starts at: "Reviews <target>". */
  label: string;
  /** How the edge reads from its target: "Reviewed by <source>". */
  inverseLabel: string;
  /** DataCite relationType for the forward and inverse edge, or null where DataCite has none. */
  datacite: { relationType: string; inverse: string } | null;
};

export const WORK_RELATION_TYPES = {
  isReviewOf: {
    inverse: 'hasReview',
    label: 'Reviews',
    inverseLabel: 'Reviewed by',
    datacite: { relationType: 'Reviews', inverse: 'IsReviewedBy' },
  },
  isReplyTo: {
    inverse: 'hasReply',
    label: 'Replies to',
    inverseLabel: 'Replied to by',
    datacite: null,
  },
  isCommentOn: {
    inverse: 'hasComment',
    label: 'Comments on',
    inverseLabel: 'Commented on by',
    datacite: null,
  },
  isPreprintOf: {
    inverse: 'hasPreprint',
    label: 'Preprint of',
    inverseLabel: 'Has preprint',
    datacite: { relationType: 'IsPreviousVersionOf', inverse: 'IsNewVersionOf' },
  },
  isVersionOf: {
    inverse: 'hasVersion',
    label: 'Version of',
    inverseLabel: 'Has version',
    datacite: { relationType: 'IsVersionOf', inverse: 'HasVersion' },
  },
  isTranslationOf: {
    inverse: 'hasTranslation',
    label: 'Translation of',
    inverseLabel: 'Translated as',
    datacite: { relationType: 'IsTranslationOf', inverse: 'HasTranslation' },
  },
  isPartOf: {
    inverse: 'hasPart',
    label: 'Part of',
    inverseLabel: 'Has part',
    datacite: { relationType: 'IsPartOf', inverse: 'HasPart' },
  },
  isSupplementTo: {
    inverse: 'isSupplementedBy',
    label: 'Supplements',
    inverseLabel: 'Supplemented by',
    datacite: { relationType: 'IsSupplementTo', inverse: 'IsSupplementedBy' },
  },
  isDerivedFrom: {
    inverse: 'hasDerivation',
    label: 'Derived from',
    inverseLabel: 'Source of',
    datacite: { relationType: 'IsDerivedFrom', inverse: 'IsSourceOf' },
  },
  references: {
    inverse: 'isReferencedBy',
    label: 'References',
    inverseLabel: 'Referenced by',
    datacite: { relationType: 'References', inverse: 'IsReferencedBy' },
  },
} as const satisfies Record<string, WorkRelationTypeDefinition>;

/** A stored relation type: Crossref's forward term. */
export type WorkRelationType = keyof typeof WORK_RELATION_TYPES;

/** A forward or inverse Crossref term, e.g. `isReviewOf` or `hasReview`. */
export type WorkRelationTerm =
  WorkRelationType | (typeof WORK_RELATION_TYPES)[WorkRelationType]['inverse'];

/** Identifier types an external target can have (a subset of Crossref's). */
export const WORK_RELATION_IDENTIFIER_TYPES = [
  'doi',
  'pmid',
  'pmcid',
  'arxiv',
  'isbn',
  'issn',
  'handle',
  'uri',
] as const;

export type WorkRelationIdentifierType = (typeof WORK_RELATION_IDENTIFIER_TYPES)[number];

/** Which end of an edge a work is at: `from` is the work that asserts it (the review). */
export type WorkRelationEnd = 'from' | 'to';

export function isWorkRelationType(value: string): value is WorkRelationType {
  return Object.prototype.hasOwnProperty.call(WORK_RELATION_TYPES, value);
}

export function isWorkRelationIdentifierType(value: string): value is WorkRelationIdentifierType {
  return (WORK_RELATION_IDENTIFIER_TYPES as readonly string[]).includes(value);
}

/**
 * The stored type for a forward or inverse term, and whether the edge has to be flipped to store
 * it: "A hasReview B" is stored as "B isReviewOf A".
 * @returns null for a term outside the vocabulary
 */
export function canonicalWorkRelationTerm(
  term: string,
): { type: WorkRelationType; reversed: boolean } | null {
  if (isWorkRelationType(term)) return { type: term, reversed: false };
  for (const [type, definition] of Object.entries(WORK_RELATION_TYPES)) {
    if (definition.inverse === term) return { type: type as WorkRelationType, reversed: true };
  }
  return null;
}

/**
 * How an edge reads from one of its ends, e.g. "Reviews" from the review and "Reviewed by" from
 * the preprint. An unknown type (from a newer vocabulary) reads as the raw term.
 */
export function workRelationLabel(type: string, end: WorkRelationEnd): string {
  if (!isWorkRelationType(type)) return type;
  const definition = WORK_RELATION_TYPES[type];
  return end === 'from' ? definition.label : definition.inverseLabel;
}

/** DOI prefixes written with a version on the end (bioRxiv, medRxiv: `…/2024.01.01.000001v2`). */
const VERSIONED_DOI_PREFIXES = ['10.1101/', '10.64898/'];
/**
 * Longest a normalized DOI may be: keeps the link-metadata cache's `doi:<DOI>` key inside the
 * 500 characters its job schema allows, and is far past any real DOI.
 */
export const MAX_DOI_LENGTH = 496;
/** A DOI's prefix, `10.` and a registrant code, then a suffix. */
const DOI_SHAPE = /^10\.\d{4,9}\/./;

/**
 * Whether a DOI, or a URL naming one, has a `.` or `..` path segment as a URL parser reads it. A
 * URL built from it (`https://doi.org/<doi>`), or doi-utils reading it as a URL, collapses the
 * segment, so the result names a different path than the string does. Read as the WHATWG URL
 * parser does: tabs and newlines are dropped, `\` is a `/`, and `%2e` is a `.`, so
 * `10.1234/a/%2E%2E/b` or `10.1234/a\..\b` is caught as well as `10.1234/a/../b`.
 */
export function hasDotSegment(value: string): boolean {
  return value
    .replace(/[\t\n\r]/g, '')
    .replace(/\\/g, '/')
    .replace(/%2e/gi, '.')
    .split('/')
    .some((segment) => segment === '.' || segment === '..');
}

/**
 * Schemes a `uri` identifier may link to: web addresses only. `new URL` reads the scheme the
 * browser will, so `javascript:` and `data:` identifiers, which React renders into `href`
 * verbatim and executes on click, are refused along with anything that isn't a URL.
 */
const URI_IDENTIFIER_PROTOCOLS = new Set(['http:', 'https:']);
/** Longest a `uri` identifier may be: past any real web address, and bounded like a DOI. */
export const MAX_URI_LENGTH = 2048;

/**
 * A `uri` identifier as a safe `href`, or null when it isn't an http or https URL. Use it
 * anywhere the identifier is linked, so a value stored before the write-side check — or one
 * written another way — can't reach `href`.
 */
export function uriIdentifierHref(identifier: string): string | null {
  // `new URL` alone is too lenient in both directions: `https:/app/admin` parses as an https
  // URL but a browser resolves that `href` against the page as a same-origin relative URL, and
  // it strips tabs, newlines and leading C0 controls the raw string would carry into `href`.
  // Require the authority form and refuse control characters before parsing.
  if (identifier.length > MAX_URI_LENGTH || !/^https?:\/\//i.test(identifier)) return null;
  // eslint-disable-next-line no-control-regex -- the point is to refuse control characters
  if (/[\x00-\x1f\x7f]/.test(identifier)) return null;
  try {
    const url = new URL(identifier);
    if (!URI_IDENTIFIER_PROTOCOLS.has(url.protocol)) return null;
    // No work is addressed with credentials, so a URL that carries them is refused: it could
    // only serve a link that reads as one host and opens another (`https://example.org@evil.com`).
    return url.username || url.password ? null : identifier;
  } catch {
    return null;
  }
}

/**
 * Normalize an external identifier so the same work always matches, or null if it isn't one.
 *
 * A DOI goes through doi-utils, as DOIs do elsewhere in Curvenote: it takes the DOI out of a
 * doi.org URL or a `doi:` prefix (and out of the URLs of some hosts, such as Zenodo),
 * and rejects anything that isn't a DOI. It's then lowercased, because DOIs are case-insensitive
 * and the stored identifier is what edges are matched on. A bioRxiv or medRxiv version (`v2`) is
 * dropped: an edge names the preprint as a whole, so storing and looking up agree whichever
 * version is written. A `.` or `..` path segment is rejected: doi-utils passes it through, but a
 * URL built from it (`https://doi.org/<doi>`) collapses to a different path than the stored value
 * names. Anything over `MAX_DOI_LENGTH` is rejected too. A `uri` must be an http or https URL of
 * at most `MAX_URI_LENGTH` (`uriIdentifierHref`), because it's rendered into `href` in the app. Other identifier types
 * are only trimmed.
 */
export function normalizeWorkRelationIdentifier(
  identifierType: WorkRelationIdentifierType,
  identifier: string,
): string | null {
  const trimmed = identifier.trim();
  if (identifierType === 'uri') return uriIdentifierHref(trimmed);
  if (identifierType !== 'doi') return trimmed || null;
  // doi-utils only knows a lowercase `doi:` prefix, with nothing after the colon.
  const bare = trimmed.replace(/^doi:\s*/i, '');
  // A `.` or `..` segment is refused before doi-utils sees it: it would collapse the segment in
  // URL input and return a different DOI than the string names.
  if (hasDotSegment(bare)) return null;
  const normalized = doi.normalize(bare)?.toLowerCase();
  if (!normalized || normalized.length > MAX_DOI_LENGTH) return null;
  // doi-utils returns what a doi.org URL's path holds without checking it is a DOI (`x` from
  // `https://doi.org/x`), and a path it decodes can hold a segment the input didn't show. Only
  // the shape is checked: `validatePart` would refuse real DOIs with `<>` (Wiley's SICI DOIs).
  if (!DOI_SHAPE.test(normalized) || hasDotSegment(normalized)) return null;
  return VERSIONED_DOI_PREFIXES.some((prefix) => normalized.startsWith(prefix))
    ? normalized.replace(/v\d+$/, '')
    : normalized;
}
