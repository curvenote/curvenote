import type { EmailPart } from '../emails/types.js';
import { HORIZON_HOURS } from '../jobs/backoff.js';
import { CROSSREF_REJECTED, CROSSREF_STATUS } from './failure.js';
import type { DoiFailureCode, SummaryLink } from './failure.js';

export type FailureEmailButton = { label: string; opens: 'submission' | 'doiSettings' };

export type FailureEmail = {
  subject: string;
  preview: string;
  heading: string;
  middle: EmailPart[];
  quote?: string;
  button: FailureEmailButton;
};

type FailureEmailFor = (siteTitle: string) => FailureEmail;

const NOT_REGISTERED = 'DOI not registered';
const NEEDS_ATTENTION = 'DOI registration needs attention';
const RETRY: FailureEmailButton = { label: 'Retry registration', opens: 'submission' };
const SUPPORT: SummaryLink = {
  text: 'support@curvenote.com',
  href: 'mailto:support@curvenote.com?subject=DOI%20registration',
};
const REJECTED_MIDDLE =
  'Crossref found a problem with the submission’s metadata, so no DOI was registered. Fix the metadata, then retry from the submission.';

const rejected: FailureEmailFor = () => ({
  subject: NOT_REGISTERED,
  preview: 'Crossref found a problem with the metadata. Fix it and retry.',
  heading: 'Crossref rejected the metadata',
  middle: [REJECTED_MIDDLE],
  button: { label: 'Fix and retry', opens: 'submission' },
});

const noAnswer: FailureEmailFor = () => ({
  subject: NEEDS_ATTENTION,
  preview: `Crossref didn’t answer after ${HORIZON_HOURS} hours. Retry when it’s back.`,
  heading: 'Crossref didn’t answer',
  middle: [
    `We tried for ${HORIZON_HOURS} hours but couldn’t confirm the registration with Crossref. Check `,
    { text: 'Crossref’s status page', href: CROSSREF_STATUS },
    ' for an incident, then retry. If it keeps happening, email ',
    SUPPORT,
    '.',
  ],
  button: RETRY,
});

const notReceived: FailureEmailFor = () => ({
  subject: NOT_REGISTERED,
  preview: 'The registration didn’t reach Crossref. Retry, or tell us.',
  heading: 'The registration didn’t reach Crossref',
  middle: [
    'We couldn’t send the registration to Crossref, so no DOI was registered. Retry, or email ',
    SUPPORT,
    ' if it happens again.',
  ],
  button: RETRY,
});

const BY_CODE = {
  [CROSSREF_REJECTED]: rejected,
  site_credentials_rejected: (siteTitle) => ({
    subject: NEEDS_ATTENTION,
    preview: 'Crossref didn’t accept this site’s credentials.',
    heading: 'Crossref didn’t accept the site’s credentials',
    middle: [
      `The Crossref login saved for ${siteTitle} may have changed. Email `,
      SUPPORT,
      ' so we can check the connection, then retry.',
    ],
    button: { label: 'View the submission', opens: 'submission' },
  }),
  no_deposit_after_horizon: noAnswer,
  no_result_after_horizon: noAnswer,
  site_not_active: (siteTitle) => ({
    subject: NEEDS_ATTENTION,
    preview: `DOIs are no longer set up for ${siteTitle}.`,
    heading: 'DOIs are no longer set up for this site',
    middle: [
      `DOI registration was turned off for ${siteTitle} before this one finished. To register it, set DOIs up again in the site’s settings.`,
    ],
    button: { label: 'Open DOI settings', opens: 'doiSettings' },
  }),
  result_unconfirmed: () => ({
    subject: NEEDS_ATTENTION,
    preview: 'Crossref received it, but we couldn’t confirm the result.',
    heading: 'We couldn’t confirm the result',
    middle: [
      'Crossref received the registration, but we couldn’t confirm whether the DOI was registered. Retry, or email ',
      SUPPORT,
      ' if it happens again.',
    ],
    button: RETRY,
  }),
  internal_error: () => ({
    subject: NEEDS_ATTENTION,
    preview: 'Something went wrong on our side. Retry, or tell us.',
    heading: 'The registration didn’t complete',
    middle: [
      'Something went wrong on our side, and we couldn’t complete the registration. Retry, or email ',
      SUPPORT,
      ' if it happens again.',
    ],
    button: RETRY,
  }),
  dispatch_failed: null,
  deposit_not_received: notReceived,
} satisfies Record<DoiFailureCode, FailureEmailFor | null>;

function isFailureCode(error: string): error is DoiFailureCode {
  return Object.prototype.hasOwnProperty.call(BY_CODE, error);
}

export function describeFailureEmail(error: string | null, siteTitle: string): FailureEmail | null {
  if (!error) {
    return notReceived(siteTitle);
  }
  if (!isFailureCode(error)) {
    return {
      ...rejected(siteTitle),
      middle: [`${REJECTED_MIDDLE} Crossref’s message:`],
      quote: error,
    };
  }
  const emailFor: FailureEmailFor | null = BY_CODE[error];
  if (!emailFor) {
    return null;
  }
  return emailFor(siteTitle);
}
