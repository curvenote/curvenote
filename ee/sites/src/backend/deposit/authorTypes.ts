import { DOI_AUTHOR_TYPE } from '@curvenote/scms-core';
import type { DoiAuthorType } from '@curvenote/scms-core';

export type SavedAuthor = { name: string; normalizedName: string; type: DoiAuthorType };

export type AuthorTypeResolution =
  | { type: DoiAuthorType; decidedBy: 'source' | 'orcid' | 'site' }
  | { type: DoiAuthorType; decidedBy: 'similar'; savedAs: string }
  | { type: null; decidedBy: null };

type AuthorToResolve = { name: string; collaboration?: boolean; orcid?: string };

/** An unknown author, or one only matched to a similar spelling, waits for Person or Organization. */
export function needsAnswer<T extends AuthorTypeResolution>(
  resolution: T,
): resolution is Extract<T, { decidedBy: 'similar' | null }> {
  return resolution.decidedBy === null || resolution.decidedBy === 'similar';
}

export function normalizeAuthorName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function similarSaved(name: string, saved: SavedAuthor[]): AuthorTypeResolution {
  const key = normalizeAuthorName(name);
  const similar = saved.filter((entry) => entry.normalizedName === key);
  const types = new Set(similar.map((entry) => entry.type));
  if (types.size !== 1) {
    return { type: null, decidedBy: null };
  }
  const [suggestion] = similar;
  return { type: suggestion.type, decidedBy: 'similar', savedAs: suggestion.name };
}

/** The source's `collaboration: true`, then an ORCID, then what the site saved for the name. */
export function resolveAuthorType(
  author: AuthorToResolve,
  saved: SavedAuthor[],
): AuthorTypeResolution {
  if (author.collaboration) {
    return { type: DOI_AUTHOR_TYPE.ORGANIZATION, decidedBy: 'source' };
  }
  if (author.orcid) {
    return { type: DOI_AUTHOR_TYPE.PERSON, decidedBy: 'orcid' };
  }
  const exact = saved.find((entry) => entry.name === author.name);
  if (exact) {
    return { type: exact.type, decidedBy: 'site' };
  }
  return similarSaved(author.name, saved);
}
