import { kindNotEligibleMessage } from '../deposit/mapper.js';
import type { DepositIssue } from '../deposit/types.js';

/** Why a registration was refused. Coarse and fixed, so it is safe to send as an analytics property. */
export type RefusalCode =
  | 'not_found'
  | 'not_published'
  | 'has_doi'
  | 'not_active'
  | 'in_progress'
  | 'unpublish_in_progress'
  | 'site_private'
  | 'prefix_changed'
  | 'kind_changed'
  | 'journal_changed'
  | 'kind_not_eligible'
  | 'deposit_not_ready'
  | 'author_type_needed'
  | 'not_queued';

export type RegistrationFailure = {
  ok: false;
  status: 400 | 404 | 409 | 503;
  code: RefusalCode;
  error: string;
  issues?: DepositIssue[];
};

function failure(
  status: RegistrationFailure['status'],
  code: RefusalCode,
  error: string,
): RegistrationFailure {
  return { ok: false, status, code, error };
}

export const NOT_FOUND = failure(404, 'not_found', 'Submission not found.');
export const NOT_PUBLISHED = failure(
  409,
  'not_published',
  'Publish this submission to register a DOI.',
);
export const HAS_DOI = failure(409, 'has_doi', 'This submission already has a DOI.');
export const NOT_ACTIVE = failure(
  409,
  'not_active',
  'The site is not set up for DOI registration.',
);
export const IN_PROGRESS = failure(409, 'in_progress', 'A registration is already in progress.');
export const UNPUBLISH_IN_PROGRESS = failure(
  409,
  'unpublish_in_progress',
  'A version of this submission is being unpublished. Register a DOI once it finishes.',
);
export const SITE_PRIVATE = failure(
  409,
  'site_private',
  "This Site is private, so its submissions can't get DOIs: a DOI must open for every reader.",
);
export const PREFIX_CHANGED = failure(
  409,
  'prefix_changed',
  "The site's DOI prefix changed. Try again.",
);
export const KIND_CHANGED = failure(
  409,
  'kind_changed',
  "The Submission Kind's DOI content type changed. Try again.",
);
export const JOURNAL_CHANGED = failure(
  409,
  'journal_changed',
  'The journal changed. Review the registration again.',
);
export const NOT_QUEUED = failure(
  503,
  'not_queued',
  'The DOI registration could not be queued. Try again.',
);

export function kindNotEligible(kindTitle: string): RegistrationFailure {
  return failure(409, 'kind_not_eligible', kindNotEligibleMessage(kindTitle));
}
