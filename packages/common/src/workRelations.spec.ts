// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  WORK_RELATION_TYPES,
  canonicalWorkRelationTerm,
  isWorkRelationType,
  normalizeWorkRelationIdentifier,
  workRelationLabel,
} from './workRelations.js';

describe('canonicalWorkRelationTerm', () => {
  it('stores a forward term as it is', () => {
    expect(canonicalWorkRelationTerm('isReviewOf')).toEqual({
      type: 'isReviewOf',
      reversed: false,
    });
  });

  it('flips an inverse term to the forward one', () => {
    expect(canonicalWorkRelationTerm('hasReview')).toEqual({ type: 'isReviewOf', reversed: true });
    expect(canonicalWorkRelationTerm('isReferencedBy')).toEqual({
      type: 'references',
      reversed: true,
    });
  });

  it('rejects a term outside the vocabulary', () => {
    expect(canonicalWorkRelationTerm('likes')).toBeNull();
    expect(canonicalWorkRelationTerm('toString')).toBeNull();
  });
});

describe('the vocabulary', () => {
  it('never uses one term for two edges', () => {
    const terms = Object.entries(WORK_RELATION_TYPES).flatMap(([type, d]) => [type, d.inverse]);
    expect(new Set(terms).size).toBe(terms.length);
  });

  it('only stores forward terms', () => {
    for (const definition of Object.values(WORK_RELATION_TYPES)) {
      expect(isWorkRelationType(definition.inverse)).toBe(false);
    }
  });
});

describe('workRelationLabel', () => {
  it('reads the edge from either end', () => {
    expect(workRelationLabel('isReviewOf', 'from')).toBe('Reviews');
    expect(workRelationLabel('isReviewOf', 'to')).toBe('Reviewed by');
  });

  it('shows an unknown type as the raw term', () => {
    expect(workRelationLabel('isFutureTermOf', 'to')).toBe('isFutureTermOf');
  });
});

describe('normalizeWorkRelationIdentifier', () => {
  it('matches a DOI however it is written', () => {
    const expected = '10.7554/elife.12345';
    for (const written of [
      '10.7554/eLife.12345',
      'https://doi.org/10.7554/eLife.12345',
      'https://www.doi.org/10.7554/eLife.12345',
      'doi.org/10.7554/eLife.12345',
      ' doi:10.7554/ELIFE.12345 ',
      'DOI: 10.7554/eLife.12345',
    ]) {
      expect(normalizeWorkRelationIdentifier('doi', written)).toBe(expected);
    }
  });

  it('takes the DOI out of a host’s own URL', () => {
    expect(normalizeWorkRelationIdentifier('doi', 'https://zenodo.org/record/1234567')).toBe(
      '10.5281/zenodo.1234567',
    );
  });

  it('rejects what isn’t a DOI', () => {
    expect(normalizeWorkRelationIdentifier('doi', 'not a doi')).toBeNull();
    expect(normalizeWorkRelationIdentifier('doi', 'https://example.org/article')).toBeNull();
    expect(normalizeWorkRelationIdentifier('doi', ' ')).toBeNull();
  });

  it('drops a bioRxiv or medRxiv version, and keeps a trailing v on other DOIs', () => {
    expect(
      normalizeWorkRelationIdentifier('doi', 'https://doi.org/10.1101/2019.12.13.875419v2'),
    ).toBe('10.1101/2019.12.13.875419');
    expect(normalizeWorkRelationIdentifier('doi', 'doi:10.1101/2019.12.13.875419V1')).toBe(
      '10.1101/2019.12.13.875419',
    );
    expect(normalizeWorkRelationIdentifier('doi', '10.64898/2026.07.28.740369v1')).toBe(
      '10.64898/2026.07.28.740369',
    );
    expect(normalizeWorkRelationIdentifier('doi', '10.0000/journal.123v2')).toBe(
      '10.0000/journal.123v2',
    );
  });

  it('only trims other identifiers', () => {
    expect(normalizeWorkRelationIdentifier('uri', ' https://Example.org/A ')).toBe(
      'https://Example.org/A',
    );
    expect(normalizeWorkRelationIdentifier('pmid', ' ')).toBeNull();
  });
});
