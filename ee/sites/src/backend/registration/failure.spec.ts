// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { HORIZON_HOURS } from '../jobs/backoff.js';
import { describeDoiFailure, summaryText } from './failure.js';

const UNSUCCESSFUL = 'Registration unsuccessful';
const NEEDS_ATTENTION = 'Registration needs attention';
const PROMPT = 'What happened when you registered the DOI?';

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

  it('sends rejected credentials to the help dialog, asking to fix the connection', () => {
    expect(describeDoiFailure('site_credentials_rejected')).toEqual({
      heading: NEEDS_ATTENTION,
      summary: [
        'Crossref did not accept the registration credentials for this Site. Contact ',
        {
          text: 'Curvenote support',
          support: { title: 'Fix the Crossref connection for this Site', prompt: PROMPT },
        },
        " to check the connection. Retry once it's fixed.",
      ],
    });
  });

  it('explains the horizon for both the deposit and the result, in the hours the jobs wait', () => {
    const expected = {
      heading: NEEDS_ATTENTION,
      summary: [
        `We couldn't confirm DOI registration after ${HORIZON_HOURS} hours of attempts. Try again, or `,
        {
          text: 'contact Curvenote support',
          support: {
            title: 'Confirm a DOI registration Crossref has not answered',
            prompt: PROMPT,
          },
        },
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

  it('does not claim nothing was registered once Crossref has received the deposit', () => {
    expect(describeDoiFailure('result_unconfirmed')).toEqual({
      heading: NEEDS_ATTENTION,
      summary: [
        "Crossref received the registration, but we couldn't confirm the result. Try again, or ",
        {
          text: 'contact Curvenote support',
          support: { title: 'Confirm the result of a DOI registration', prompt: PROMPT },
        },
        ' if the problem continues.',
      ],
    });
  });

  it('does not claim nothing was registered when an internal error may have followed the send', () => {
    expect(describeDoiFailure('internal_error')).toEqual({
      heading: UNSUCCESSFUL,
      summary: [
        "We couldn't complete the registration. Try again, or ",
        {
          text: 'contact Curvenote support',
          support: { title: 'Complete a DOI registration that failed', prompt: PROMPT },
        },
        ' if the problem continues.',
      ],
    });
  });

  it('never sends the user to an email address', () => {
    for (const code of [
      'site_credentials_rejected',
      'no_deposit_after_horizon',
      'no_result_after_horizon',
      'result_unconfirmed',
      'internal_error',
    ]) {
      expect(JSON.stringify(describeDoiFailure(code))).not.toContain('mailto:');
    }
  });

  it('never shows an internal code', () => {
    const expected = {
      heading: UNSUCCESSFUL,
      summary: ["We couldn't submit the registration to Crossref. No DOI was registered."],
    };
    for (const code of ['dispatch_failed', 'deposit_not_received', null]) {
      expect(describeDoiFailure(code)).toEqual(expected);
    }
  });
});
