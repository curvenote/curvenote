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
 * Normalize an external identifier so the same work always matches, or null if it isn't one.
 *
 * A DOI goes through doi-utils, as DOIs do elsewhere in Curvenote: it takes the DOI out of a
 * doi.org URL or a `doi:` prefix (and out of the URLs of some hosts, such as Zenodo),
 * and rejects anything that isn't a DOI. It's then lowercased, because DOIs are case-insensitive
 * and the stored identifier is what edges are matched on. A bioRxiv or medRxiv version (`v2`) is
 * dropped: an edge names the preprint as a whole, so storing and looking up agree whichever
 * version is written. Other identifier types are only trimmed.
 */
export function normalizeWorkRelationIdentifier(
  identifierType: WorkRelationIdentifierType,
  identifier: string,
): string | null {
  const trimmed = identifier.trim();
  if (identifierType !== 'doi') return trimmed || null;
  // doi-utils only knows a lowercase `doi:` prefix, with nothing after the colon.
  const bare = trimmed.replace(/^doi:\s*/i, '');
  const normalized = doi.normalize(bare)?.toLowerCase();
  if (!normalized) return null;
  return VERSIONED_DOI_PREFIXES.some((prefix) => normalized.startsWith(prefix))
    ? normalized.replace(/v\d+$/, '')
    : normalized;
}
