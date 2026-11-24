// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { doiNotification } from './notification.js';

const target = {
  submissionTitle: 'Draft note 12',
  siteTitle: 'n.orth',
  submissionUrl: 'https://app.test/app/sites/north/submissions/sub-1',
  doiSettingsUrl: 'https://app.test/app/sites/north/doi',
};
const attempt = {
  status: 'FAILED',
  error: null,
  warning: null,
  doi: '10.62329/abcd1234',
  startedAt: '2026-10-21T14:02:11.000Z',
  registeredAt: null,
};

function labels(email: ReturnType<typeof doiNotification>) {
  return email?.templateProps.details.map((detail) => detail.label);
}

describe('doiNotification', () => {
  it("a Crossref rejection gets the failure email, quoting Crossref's words", () => {
    const email = doiNotification({ ...attempt, error: 'Author name missing' }, target);

    expect(email).toMatchObject({
      eventType: 'DOI_REGISTRATION_FAILED',
      subject: 'DOI not registered: Draft note 12',
      ignoreUnsubscribe: true,
      templateProps: {
        heading: 'Crossref rejected the metadata',
        quote: 'Author name missing',
        button: { label: 'Fix and retry', href: target.submissionUrl },
      },
    });
  });

  it('opens with the submission and the site, then the reason', () => {
    const email = doiNotification({ ...attempt, error: 'internal_error' }, target);

    expect(email?.templateProps.paragraphs).toHaveLength(2);
    expect(email?.templateProps.paragraphs[0]).toEqual([
      'The DOI registration you started for ',
      { strong: 'Draft note 12' },
      ' on n.orth didn’t finish.',
    ]);
  });

  it('shows the DOI as plain text while it is not registered, and when the attempt started', () => {
    const email = doiNotification({ ...attempt, error: 'internal_error' }, target);

    expect(email?.templateProps.details).toEqual([
      { label: 'DOI', value: '10.62329/abcd1234', mono: true, primary: true },
      { label: 'Submission', value: 'Draft note 12' },
      { label: 'Site', value: 'n.orth' },
      { label: 'Started', value: 'October 21, 2026, 2:02 PM UTC' },
    ]);
  });

  it('says the failure email is sent even to someone who turned emails off', () => {
    const email = doiNotification({ ...attempt, error: 'internal_error' }, target);

    expect(email?.templateProps.reason).toContain('even if you’ve turned off emails');
  });

  it('the button opens DOI settings when DOIs were turned off for the site', () => {
    const email = doiNotification({ ...attempt, error: 'site_not_active' }, target);

    expect(email?.templateProps.button).toEqual({
      label: 'Open DOI settings',
      href: target.doiSettingsUrl,
    });
  });

  it('an attempt that could not be queued gets no email: the admin saw it on screen', () => {
    expect(doiNotification({ ...attempt, error: 'dispatch_failed' }, target)).toBeNull();
  });

  it('a registered DOI gets the success email, respecting unsubscribes', () => {
    const email = doiNotification(
      { ...attempt, status: 'SUCCEEDED', registeredAt: '2026-10-21T14:05:40.000Z' },
      target,
    );

    expect(email).toMatchObject({
      eventType: 'DOI_REGISTRATION_COMPLETED',
      subject: 'DOI registered: Draft note 12',
      ignoreUnsubscribe: false,
      templateProps: {
        preview: '10.62329/abcd1234 is registered with Crossref and ready to cite.',
        heading: 'Your DOI is registered',
        button: { label: 'View the submission', href: target.submissionUrl },
        reason: 'You’re getting this because you started this DOI registration.',
      },
    });
    expect(email?.templateProps.paragraphs).toHaveLength(2);
    expect(email?.templateProps.quote).toBeUndefined();
  });

  it('a registered DOI is a link, with the day it was registered', () => {
    const email = doiNotification(
      { ...attempt, status: 'SUCCEEDED', registeredAt: '2026-10-21T14:05:40.000Z' },
      target,
    );

    expect(email?.templateProps.details).toEqual([
      {
        label: 'DOI',
        value: 'https://doi.org/10.62329/abcd1234',
        href: 'https://doi.org/10.62329/abcd1234',
        mono: true,
        primary: true,
      },
      { label: 'Submission', value: 'Draft note 12' },
      { label: 'Site', value: 'n.orth' },
      { label: 'Registered', value: 'October 21, 2026' },
    ]);
  });

  it('leaves the date out when the registration has none stored', () => {
    const email = doiNotification({ ...attempt, status: 'SUCCEEDED' }, target);

    expect(labels(email)).toEqual(['DOI', 'Submission', 'Site']);
  });

  it("a DOI registered with a warning adds a paragraph and quotes Crossref's note", () => {
    const email = doiNotification(
      { ...attempt, status: 'SUCCEEDED', warning: 'Title is very long' },
      target,
    );

    expect(email?.subject).toBe('DOI registered: Draft note 12');
    expect(email?.templateProps.paragraphs).toHaveLength(3);
    expect(email?.templateProps.quote).toBe('Title is very long');
  });

  it.each(['PENDING', 'QUEUED'])('an attempt still %s gets no email', (status) => {
    expect(doiNotification({ ...attempt, status }, target)).toBeNull();
  });
});
