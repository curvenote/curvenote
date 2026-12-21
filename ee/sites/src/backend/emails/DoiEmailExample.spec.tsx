// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FailedDoiEmailExample, RegisteredDoiEmailExample } from './DoiEmailExample.js';
import type { FailedDoiEmailFields, RegisteredDoiEmailFields } from './DoiEmailExample.js';

const asBaseUrl = (path: string) => `https://app.test${path}`;
const emailAssets = 'https://cdn.curvenote.com/static/email';
const unsubscribeUrl = 'https://app.test/unsubscribe?token=t';
const submission = {
  submissionTitle: 'Draft note 12',
  siteTitle: 'Curve Space',
  doi: '10.62329/abcd1234',
  submissionUrl: 'https://app.test/app/sites/curve-space/submissions/sub-1',
};
const failedFields: FailedDoiEmailFields = {
  ...submission,
  doiSettingsUrl: 'https://app.test/app/sites/curve-space/doi',
  error: 'crossref_rejected',
  startedAt: '2026-11-17T09:12:00.000Z',
};
const registeredFields: RegisteredDoiEmailFields = {
  ...submission,
  warning: '',
  registeredAt: '2026-11-17T09:14:00.000Z',
};

function failed(overrides: Partial<FailedDoiEmailFields> = {}) {
  return renderToStaticMarkup(
    <FailedDoiEmailExample
      {...failedFields}
      {...overrides}
      asBaseUrl={asBaseUrl}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
    />,
  );
}

function registered(overrides: Partial<RegisteredDoiEmailFields> = {}) {
  return renderToStaticMarkup(
    <RegisteredDoiEmailExample
      {...registeredFields}
      {...overrides}
      asBaseUrl={asBaseUrl}
      emailAssets={emailAssets}
      unsubscribeUrl={unsubscribeUrl}
    />,
  );
}

describe('FailedDoiEmailExample', () => {
  it('writes the email of the failure code typed in', () => {
    const html = failed({ error: 'site_not_active' });

    expect(html).toContain('DOIs are no longer set up for this site');
    expect(html).toContain('href="https://app.test/app/sites/curve-space/doi"');
    expect(html).toContain('Open DOI settings');
  });

  it("quotes Crossref's message when the failure is not a known code", () => {
    const html = failed({ error: 'Author name missing for contributor 2' });

    expect(html).toContain('Crossref rejected the metadata');
    expect(html).toContain('Author name missing for contributor 2');
  });

  it('has no unsubscribe link, as the email that is sent has none', () => {
    expect(failed()).not.toContain('unsubscribe?token');
  });

  it('refuses a failure that sends no email', () => {
    expect(() => failed({ error: 'dispatch_failed' })).toThrow('No email is sent');
  });
});

describe('RegisteredDoiEmailExample', () => {
  it('links the DOI and the submission, and offers to unsubscribe', () => {
    const html = registered();

    expect(html).toContain('Your DOI is registered');
    expect(html).toContain('href="https://doi.org/10.62329/abcd1234"');
    expect(html).toContain('href="https://app.test/app/sites/curve-space/submissions/sub-1"');
    expect(html).toContain(`href="${unsubscribeUrl}"`);
  });

  it("adds Crossref's warning only when one is typed in", () => {
    expect(registered()).not.toContain('with a note about the metadata');

    const html = registered({ warning: 'Author name missing for contributor 2' });

    expect(html).toContain('with a note about the metadata');
    expect(html).toContain('Author name missing for contributor 2');
  });
});
