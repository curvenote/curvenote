/**
 * Why a DOI registration failed, as stored in `DoiDeposit.error`. Kept free of server imports so
 * the DOI row's types and the timeline formatter can read it.
 */

import { HORIZON_HOURS } from '../jobs/backoff.js';

/** Stored when Crossref rejected a deposit without saying why. */
export const CROSSREF_REJECTED = 'crossref_rejected';

export type SummaryLink = { text: string; href: string };

export type DoiFailureReason = {
  heading: string;
  /** Read in order; the DOI row renders each `SummaryLink` as a link, the timeline as its text. */
  summary: (string | SummaryLink)[];
  /** Crossref's own words, shown folded: they are schema errors a site admin rarely needs. */
  detail?: string;
};

const UNSUCCESSFUL = 'Registration unsuccessful';
const NEEDS_ATTENTION = 'Registration needs attention';
const SUPPORT_EMAIL = 'mailto:support@curvenote.com';
const CROSSREF_STATUS = 'https://status.crossref.org/';

const REJECTED = ['Crossref rejected the metadata. Fix the submission and retry.'];
const NOT_SUBMITTED: DoiFailureReason = {
  heading: UNSUCCESSFUL,
  summary: ["We couldn't submit the registration to Crossref. No DOI was registered."],
};
const NO_ANSWER: DoiFailureReason = {
  heading: NEEDS_ATTENTION,
  summary: [
    `We couldn't confirm DOI registration after ${HORIZON_HOURS} hours of attempts. Try again, or `,
    { text: 'contact Curvenote support', href: SUPPORT_EMAIL },
    ' if the problem continues. You can also ',
    { text: "view Crossref's status", href: CROSSREF_STATUS },
    ' to check for a reported incident.',
  ],
};

/**
 * `DoiDeposit.error` holds either a code our jobs wrote or, for a rejection, Crossref's message.
 * Codes never reach the page: an unknown code would read as Crossref's message, so this table is
 * the list of codes itself and `DoiFailureCode` is derived from it.
 */
const BY_CODE = {
  [CROSSREF_REJECTED]: { heading: UNSUCCESSFUL, summary: REJECTED },
  site_credentials_rejected: {
    heading: NEEDS_ATTENTION,
    summary: [
      'Crossref did not accept the registration credentials for this Site. Contact ',
      { text: 'Curvenote support', href: SUPPORT_EMAIL },
      " to check the connection. Retry once it's fixed.",
    ],
  },
  no_deposit_after_horizon: NO_ANSWER,
  no_result_after_horizon: NO_ANSWER,
  site_not_active: { heading: UNSUCCESSFUL, summary: ['DOIs are no longer set up for this site.'] },
  internal_error: NOT_SUBMITTED,
  dispatch_failed: NOT_SUBMITTED,
  deposit_not_received: NOT_SUBMITTED,
} satisfies Record<string, DoiFailureReason>;

/**
 * Every code our jobs write to `DoiDeposit.error`, as opposed to Crossref's own rejection message
 * (a free-form string `describeDoiFailure` also has to accept). Typing `failDeposit`'s input on
 * this union turns a code without readable copy into a `tsc` error instead of a silent "Crossref
 * rejected the metadata" for our own internal failure.
 */
export type DoiFailureCode = keyof typeof BY_CODE;

/** Looked up by an arbitrary stored string, not just a known `DoiFailureCode`: Crossref's own
 * rejection messages land here too, and must miss the lookup rather than index into it. */
const lookup: Partial<Record<string, DoiFailureReason>> = BY_CODE;

export function describeDoiFailure(error: string | null): DoiFailureReason {
  if (!error) {
    return NOT_SUBMITTED;
  }
  return lookup[error] ?? { heading: UNSUCCESSFUL, summary: REJECTED, detail: error };
}

export function summaryText({ summary }: DoiFailureReason): string {
  return summary.map((part) => (typeof part === 'string' ? part : part.text)).join('');
}
