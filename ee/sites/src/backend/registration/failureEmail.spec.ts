// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { HORIZON_HOURS } from '../jobs/backoff.js';
import { describeFailureEmail } from './failureEmail.js';

const SITE = 'n.orth';

function textOf(error: string | null) {
  return JSON.stringify(describeFailureEmail(error, SITE));
}

describe('describeFailureEmail', () => {
  it("quotes Crossref's own words when it said why it rejected the metadata", () => {
    const email = describeFailureEmail('Author name missing', SITE);

    expect(email).toMatchObject({
      subject: 'DOI not registered',
      heading: 'Crossref rejected the metadata',
      quote: 'Author name missing',
      button: { label: 'Fix and retry', opens: 'submission' },
    });
    expect(email?.middle.at(-1)).toContain('Crossref’s message:');
  });

  it('announces no quote when Crossref rejected the metadata without saying why', () => {
    const email = describeFailureEmail('crossref_rejected', SITE);

    expect(email?.heading).toBe('Crossref rejected the metadata');
    expect(email?.quote).toBeUndefined();
    expect(textOf('crossref_rejected')).not.toContain('Crossref’s message');
  });

  it('sends nothing for an attempt that could not be queued: the admin saw it on screen', () => {
    expect(describeFailureEmail('dispatch_failed', SITE)).toBeNull();
  });

  it('reads an attempt with no stored reason as never having reached Crossref', () => {
    expect(describeFailureEmail(null, SITE)).toEqual(
      describeFailureEmail('deposit_not_received', SITE),
    );
    expect(describeFailureEmail(null, SITE)?.heading).toBe(
      'The registration didn’t reach Crossref',
    );
  });

  it('gives the hours the jobs wait, for both the deposit and the result', () => {
    const deposit = describeFailureEmail('no_deposit_after_horizon', SITE);

    expect(deposit).toEqual(describeFailureEmail('no_result_after_horizon', SITE));
    expect(deposit?.subject).toBe('DOI registration needs attention');
    expect(textOf('no_deposit_after_horizon')).toContain(`${HORIZON_HOURS} hours`);
  });

  it('names the site whose Crossref credentials were not accepted', () => {
    expect(textOf('site_credentials_rejected')).toContain('The Crossref login saved for n.orth');
  });

  it('sends the admin to DOI settings when DOIs were turned off, and to the submission otherwise', () => {
    expect(describeFailureEmail('site_not_active', SITE)?.button).toEqual({
      label: 'Open DOI settings',
      opens: 'doiSettings',
    });
    for (const code of [
      'crossref_rejected',
      'site_credentials_rejected',
      'no_result_after_horizon',
      'result_unconfirmed',
      'internal_error',
      'deposit_not_received',
    ]) {
      expect(describeFailureEmail(code, SITE)?.button.opens).toBe('submission');
    }
  });

  it.each(['result_unconfirmed', 'internal_error', 'site_credentials_rejected', 'site_not_active'])(
    'does not claim nothing was registered for %s: Crossref may already have the deposit',
    (code) => {
      expect(textOf(code).toLowerCase()).not.toContain('no doi was registered');
      expect(describeFailureEmail(code, SITE)?.subject).toBe('DOI registration needs attention');
    },
  );

  it.each(['crossref_rejected', 'deposit_not_received'])(
    'says no DOI was registered for %s: Crossref rejected it or never got it',
    (code) => {
      expect(textOf(code)).toContain('no DOI was registered');
      expect(describeFailureEmail(code, SITE)?.subject).toBe('DOI not registered');
    },
  );

  it('links support by email, since an email cannot open the help dialog', () => {
    for (const code of ['site_credentials_rejected', 'result_unconfirmed', 'internal_error']) {
      expect(textOf(code)).toContain('mailto:support@curvenote.com');
    }
  });
});
