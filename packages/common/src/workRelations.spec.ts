// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  MAX_URI_LENGTH,
  WORK_RELATION_TYPES,
  canonicalWorkRelationTerm,
  hasDotSegment,
  isWorkRelationType,
  normalizeWorkRelationIdentifier,
  uriIdentifierHref,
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

  it('rejects a DOI whose path has a dot segment, and one too long to key on', () => {
    for (const written of [
      '10.1234/../../../etc/passwd',
      '10.1234/x/../../y',
      '10.1234/./x',
      'https://doi.org/10.1234/../x',
      `10.1234/${'a'.repeat(497)}`,
      `doi:10.1234/${'a'.repeat(10_000)}`,
      // As a URL parser reads them: %2e is a dot, a backslash is a slash, a tab is dropped
      'https://doi.org/10.1234/a/%2E%2E/b',
      'https://doi.org/10.1234/%2e%2e/10.5555/other',
      'https://doi.org/10.1234/a\\..\\b',
      'https://doi.org/10.1234/a/.\t./b',
      'https://doi.org/10.1234/%2e%2e/x',
      // What a doi.org path holds has to be a DOI
      'https://doi.org/x',
    ]) {
      expect(normalizeWorkRelationIdentifier('doi', written)).toBeNull();
    }
    // At the bound it is still a DOI; a '..' inside a segment is too.
    expect(normalizeWorkRelationIdentifier('doi', `10.1234/${'a'.repeat(488)}`)).toHaveLength(496);
    expect(normalizeWorkRelationIdentifier('doi', '10.1234/a..b')).toBe('10.1234/a..b');
    // A real DOI with characters doi-utils' pattern leaves out still reads from a doi.org URL
    expect(
      normalizeWorkRelationIdentifier(
        'doi',
        'https://doi.org/10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-O',
      ),
    ).not.toBeNull();
  });

  it('reads a dot segment as a URL parser does', () => {
    expect(hasDotSegment('10.1234/a/../b')).toBe(true);
    expect(hasDotSegment('10.1234/a/%2E%2e/b')).toBe(true);
    expect(hasDotSegment('10.1234/a/.%2e/b')).toBe(true);
    expect(hasDotSegment('10.1234/a\\.\\b')).toBe(true);
    expect(hasDotSegment('10.1234/a..b')).toBe(false);
    expect(hasDotSegment('10.1234/a.%2eb')).toBe(false);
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

  it('keeps a uri only when it is an http or https URL', () => {
    expect(normalizeWorkRelationIdentifier('uri', ' https://Example.org/A ')).toBe(
      'https://Example.org/A',
    );
    expect(normalizeWorkRelationIdentifier('uri', 'http://example.org/a?b=c#d')).toBe(
      'http://example.org/a?b=c#d',
    );
    // Schemes the browser would run or resolve differently are refused, however they are cased
    // or spaced
    for (const written of [
      'javascript:alert(document.domain)',
      'JavaScript:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'ftp://example.org/a',
      'example.org/a',
      '//example.org/a',
      ' ',
    ]) {
      expect(normalizeWorkRelationIdentifier('uri', written)).toBeNull();
    }
  });

  it('only trims other identifiers', () => {
    expect(normalizeWorkRelationIdentifier('pmid', ' 12345 ')).toBe('12345');
    expect(normalizeWorkRelationIdentifier('pmid', ' ')).toBeNull();
  });
});

describe('uriIdentifierHref', () => {
  it('links an http or https URL and nothing else', () => {
    expect(uriIdentifierHref('https://example.org/a')).toBe('https://example.org/a');
    expect(uriIdentifierHref('HTTPS://Example.org/A')).toBe('HTTPS://Example.org/A');
    expect(uriIdentifierHref('http://example.org')).toBe('http://example.org');
    expect(uriIdentifierHref('javascript:alert(1)')).toBeNull();
    expect(uriIdentifierHref('data:text/html,x')).toBeNull();
    expect(uriIdentifierHref('not a url')).toBeNull();
    expect(uriIdentifierHref(' ')).toBeNull();
  });

  it('refuses authority-less http(s) values a browser resolves against the page', () => {
    expect(uriIdentifierHref('https:/app/admin')).toBeNull();
    expect(uriIdentifierHref('https:foo')).toBeNull();
    expect(uriIdentifierHref('https:example.org/a')).toBeNull();
  });

  it('refuses values carrying control characters `new URL` would strip', () => {
    expect(uriIdentifierHref('ht\ttps://example.org/a')).toBeNull();
    expect(uriIdentifierHref('\u0001https://example.org/a')).toBeNull();
    expect(uriIdentifierHref('https://example.org/a\n')).toBeNull();
  });

  it('refuses a uri too long to be a real address', () => {
    const base = 'https://example.org/';
    const longest = base + 'a'.repeat(MAX_URI_LENGTH - base.length);
    expect(uriIdentifierHref(longest)).toBe(longest);
    expect(uriIdentifierHref(longest + 'a')).toBeNull();
    expect(normalizeWorkRelationIdentifier('uri', ` ${longest} `)).toBe(longest);
  });

  it('refuses a uri carrying credentials, which reads as one host and opens another', () => {
    expect(uriIdentifierHref('https://example.org@evil.com/a')).toBeNull();
    expect(uriIdentifierHref('https://user:pass@example.org/a')).toBeNull();
    expect(uriIdentifierHref('https://:pass@example.org/a')).toBeNull();
    expect(uriIdentifierHref('https://example.org/a@b')).toBe('https://example.org/a@b');
  });
});
