// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { HORIZON_HOURS } from '../jobs/backoff.js';
import { describeDoiFailure, summaryText } from './failure.js';

const UNSUCCESSFUL = 'Registration unsuccessful';
const NEEDS_ATTENTION = 'Registration needs attention';
const SUPPORT = 'mailto:support@curvenote.com';

describe('describeDoiFailure', () => {
  it('shows Crossref rejection message folded under a readable summary', () => {
    const xsd = 'Error validating schema crossref5.3.1.xsd : Error: cvc-complex-type.2.4.a';
    expect(describeDoiFailure(xsd)).toEqual({
      heading: UNSUCCESSFUL,
      summary: ['Crossref rejected the metadata. Fix the submission and retry.'],
      detail: xsd,
    });
  });

  it('gives the rejection summary without details when Crossref gave no message', () => {
    expect(describeDoiFailure('crossref_rejected')).toEqual({
      heading: UNSUCCESSFUL,
      summary: ['Crossref rejected the metadata. Fix the submission and retry.'],
    });
  });

  it('sends rejected credentials to support', () => {
    expect(describeDoiFailure('site_credentials_rejected')).toEqual({
      heading: NEEDS_ATTENTION,
      summary: [
        'Crossref did not accept the registration credentials for this Site. Contact ',
        { text: 'Curvenote support', href: SUPPORT },
        " to check the connection. Retry once it's fixed.",
      ],
    });
  });

  it('explains the horizon for both the deposit and the result, in the hours the jobs wait', () => {
    const expected = {
      heading: NEEDS_ATTENTION,
      summary: [
        `We couldn't confirm DOI registration after ${HORIZON_HOURS} hours of attempts. Try again, or `,
        { text: 'contact Curvenote support', href: SUPPORT },
        ' if the problem continues. You can also ',
        { text: "view Crossref's status", href: 'https://status.crossref.org/' },
        ' to check for a reported incident.',
      ],
    };
    expect(describeDoiFailure('no_deposit_after_horizon')).toEqual(expected);
    expect(describeDoiFailure('no_result_after_horizon')).toEqual(expected);
  });

  it('reads as plain text with each link kept as its words', () => {
    expect(summaryText(describeDoiFailure('site_credentials_rejected'))).toBe(
      "Crossref did not accept the registration credentials for this Site. Contact Curvenote support to check the connection. Retry once it's fixed.",
    );
  });

  it('explains a site that is no longer set up', () => {
    expect(describeDoiFailure('site_not_active')).toEqual({
      heading: UNSUCCESSFUL,
      summary: ['DOIs are no longer set up for this site.'],
    });
  });

  it('never shows an internal code', () => {
    const expected = {
      heading: UNSUCCESSFUL,
      summary: ["We couldn't submit the registration to Crossref. No DOI was registered."],
    };
    for (const code of ['internal_error', 'dispatch_failed', 'deposit_not_received', null]) {
      expect(describeDoiFailure(code)).toEqual(expected);
    }
  });
});
