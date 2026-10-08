// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DoiRegistrationState } from './DoiRegistrationState.js';
import type { RegisterDoiFetcher } from './DoiRow.js';
import type { DoiRegistrationView } from './types.js';

type FormProps = { children?: ReactNode };

const fetcher = {
  state: 'idle',
  Form: ({ children }: FormProps) => <form>{children}</form>,
} as unknown as RegisterDoiFetcher;

function render(registration: DoiRegistrationView, canRegister = true) {
  return renderToStaticMarkup(
    <DoiRegistrationState
      registration={registration}
      canRegister={canRegister}
      fetcher={fetcher}
    />,
  );
}

const doi = '10.62329/abcd1234';

describe('DoiRegistrationState', () => {
  it('shows a first attempt being sent', () => {
    const html = render({ status: 'SUBMITTING', doi, phase: 'sending', retried: false });
    expect(html).toContain('Registration in progress');
    expect(html).toContain('Sending to Crossref…');
    expect(html).not.toContain('Retry');
  });

  it('shows a retried attempt being resent', () => {
    const html = render({ status: 'SUBMITTING', doi, phase: 'sending', retried: true });
    expect(html).toContain('Resubmitting to Crossref…');
  });

  it('shows the wait for Crossref with the DOI as plain text', () => {
    const html = render({ status: 'SUBMITTING', doi, phase: 'waiting', retried: false });
    expect(html).toContain('Waiting for Crossref');
    expect(html).toContain('Crossref has received the registration and is checking it.');
    expect(html).toContain(doi);
    expect(html).not.toContain('href=');
  });

  it('shows the reason and Retry for someone who can register', () => {
    const html = render({
      status: 'FAILED',
      doi,
      reason: {
        heading: 'Registration unsuccessful',
        summary: ['Crossref rejected the metadata. Fix the submission and retry.'],
      },
    });
    expect(html).toContain('Registration unsuccessful');
    expect(html).toContain('Fix the submission and retry.');
    expect(html).toContain('value="register-doi"');
    expect(html).not.toContain('<details');
    expect(html).not.toContain('mailto:');
  });

  it('folds Crossref message under the summary', () => {
    const html = render({
      status: 'FAILED',
      doi,
      reason: {
        heading: 'Registration unsuccessful',
        summary: ['Crossref rejected the metadata. Fix the submission and retry.'],
        detail: 'cvc-complex-type.2.4.a',
      },
    });
    expect(html).toContain('<details');
    expect(html).toContain('Show Crossref&#x27;s message');
    expect(html).toContain('cvc-complex-type.2.4.a');
  });

  it('links support and Crossref status inside the summary and keeps Retry', () => {
    const html = render({
      status: 'FAILED',
      doi,
      reason: {
        heading: 'Registration needs attention',
        summary: [
          'Try again, or ',
          { text: 'contact Curvenote support', href: 'mailto:support@curvenote.com' },
          '. You can also ',
          { text: "view Crossref's status", href: 'https://status.crossref.org/' },
          '.',
        ],
      },
    });
    expect(html).toContain('Registration needs attention');
    expect(html).toContain('Try again, or <a href="mailto:support@curvenote.com"');
    expect(html).toContain('>contact Curvenote support</a>. You can also <a');
    expect(html).toContain('>view Crossref&#x27;s status</a>.');
    expect(html).toMatch(
      /href="https:\/\/status.crossref.org\/" target="_blank" rel="noopener noreferrer"/,
    );
    expect(html).not.toMatch(/href="mailto:[^"]*" target=/);
    expect(html).toContain('Retry');
  });

  it('hides Retry but keeps the support link from someone who cannot register', () => {
    const html = render(
      {
        status: 'FAILED',
        doi,
        reason: {
          heading: 'Registration needs attention',
          summary: [
            'Contact ',
            { text: 'Curvenote support', href: 'mailto:support@curvenote.com' },
            ' to check the connection.',
          ],
        },
      },
      false,
    );
    expect(html).toContain('Contact <a href="mailto:support@curvenote.com"');
    expect(html).not.toContain('Retry');
  });

  it('shows a registered DOI as a link with no badge', () => {
    const html = render({ status: 'REGISTERED', doi });
    expect(html).toContain(`href="https://doi.org/${doi}"`);
    expect(html).not.toContain('Registered with a warning');
  });

  it('shows Crossref warning next to a registered DOI', () => {
    const html = render({ status: 'REGISTERED', doi, warning: 'Added with conflict' });
    expect(html).toContain(`href="https://doi.org/${doi}"`);
    expect(html).toContain('Registered with a warning');
    expect(html).toContain('Crossref registered the DOI but reported: Added with conflict');
  });
});
