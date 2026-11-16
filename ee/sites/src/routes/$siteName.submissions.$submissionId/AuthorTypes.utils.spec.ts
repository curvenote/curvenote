// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { DepositSummary } from '../../backend/deposit/types.js';
import {
  authorsAwaitingAnswer,
  needsAuthorAnswers,
  reviewedSummary,
  serializeAnswers,
} from './AuthorTypes.utils.js';

const authors: DepositSummary['authors'] = [
  { name: 'Steve Purves', orcid: '0000-0002-0760-5497', type: 'PERSON', decidedBy: 'orcid' },
  { name: 'n orth', type: 'ORGANIZATION', decidedBy: 'similar', savedAs: 'n.orth' },
  { name: 'Count All Pebbles', type: null, decidedBy: null },
  { name: 'Sam Patel', type: 'PERSON', decidedBy: 'site' },
];

const summary: DepositSummary = {
  contentType: 'PREPRINT',
  title: 'A draft note',
  date: '2026-10-01',
  authors,
  hasAbstract: true,
  citationCount: 0,
};

describe('authorsAwaitingAnswer', () => {
  it('lists unknown authors and similar spellings nobody has confirmed', () => {
    expect(authorsAwaitingAnswer(authors, {}).map((author) => author.name)).toEqual([
      'n orth',
      'Count All Pebbles',
    ]);
  });

  it('is empty once each of them has an answer', () => {
    expect(
      authorsAwaitingAnswer(authors, { 'n orth': 'ORGANIZATION', 'Count All Pebbles': 'PERSON' }),
    ).toEqual([]);
  });
});

describe('needsAuthorAnswers', () => {
  const settled = { ...summary, authors: authors.filter((author) => author.decidedBy === 'site') };

  it('is true for a ready registration with an author to answer', () => {
    expect(needsAuthorAnswers({ kind: 'ready', prefix: '10.1', warnings: [], summary })).toBe(true);
  });

  it('is false once every author is settled, or when the registration is not ready', () => {
    expect(
      needsAuthorAnswers({ kind: 'ready', prefix: '10.1', warnings: [], summary: settled }),
    ).toBe(false);
    expect(needsAuthorAnswers({ kind: 'blocked', issues: [] })).toBe(false);
  });
});

describe('serializeAnswers', () => {
  it('sends the answers as the list the Register action reads', () => {
    expect(JSON.parse(serializeAnswers({ 'n orth': 'ORGANIZATION' }))).toEqual([
      { name: 'n orth', type: 'ORGANIZATION' },
    ]);
  });
});

describe('reviewedSummary', () => {
  it('is the summary of a ready registration', () => {
    expect(reviewedSummary({ kind: 'ready', prefix: '10.1', warnings: [], summary }, null)).toBe(
      summary,
    );
  });

  it('is the chosen type when the kind is turned on, and nothing until one is chosen', () => {
    const readiness = {
      kind: 'enable_kind' as const,
      kindTitle: 'Post',
      options: [
        {
          contentType: 'PREPRINT' as const,
          readiness: { kind: 'ready' as const, prefix: '10.1', warnings: [], summary },
        },
        {
          contentType: 'JOURNAL_ARTICLE' as const,
          readiness: { kind: 'blocked' as const, issues: [] },
        },
      ],
    };
    expect(reviewedSummary(readiness, 'PREPRINT')).toBe(summary);
    expect(reviewedSummary(readiness, 'JOURNAL_ARTICLE')).toBeUndefined();
    expect(reviewedSummary(readiness, null)).toBeUndefined();
  });
});
