import type { DoiAuthorType, DoiContentType } from '@curvenote/scms-core';
import { needsAnswer } from '../../backend/deposit/authorTypes.js';
import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import type { DepositIssue, DepositSummary } from '../../backend/deposit/types.js';
import type { RegistrableDoiReadiness } from './RegisterDoi.utils.js';

export type SummaryAuthor = DepositSummary['authors'][number];

/** Person or Organization picked in the dialog, by author name. */
export type AuthorAnswers = Record<string, DoiAuthorType>;

export type AuthorAnswersControl = {
  answers: AuthorAnswers;
  onAnswer: (name: string, type: DoiAuthorType) => void;
};

export function authorsAwaitingAnswer(
  authors: SummaryAuthor[],
  answers: AuthorAnswers,
): SummaryAuthor[] {
  return authors.filter((author) => needsAnswer(author) && !answers[author.name]);
}

/** An issue about one author, shown in that author's row rather than above the list. */
export function aboutAnAuthor(issue: DepositIssue): boolean {
  return issue.path?.startsWith('authors[') ?? false;
}

/** Ready to register except for authors whose person or organization answer is missing. */
export function needsAuthorAnswers(
  readiness: DoiReadiness,
): readiness is Extract<DoiReadiness, { kind: 'ready' }> {
  return readiness.kind === 'ready' && readiness.summary.authors.some(needsAnswer);
}

export function serializeAnswers(answers: AuthorAnswers): string {
  return JSON.stringify(Object.entries(answers).map(([name, type]) => ({ name, type })));
}

/** The summary the dialog shows, so the one whose authors Register waits on. */
export function reviewedSummary(
  readiness: RegistrableDoiReadiness,
  chosen: DoiContentType | null,
): DepositSummary | undefined {
  if (readiness.kind === 'ready') {
    return readiness.summary;
  }
  const option = readiness.options.find((candidate) => candidate.contentType === chosen);
  if (option?.readiness.kind !== 'ready') {
    return undefined;
  }
  return option.readiness.summary;
}
