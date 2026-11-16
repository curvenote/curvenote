// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFetcher: () => ({ state: 'idle', data: undefined, submit: vi.fn() }),
  useLocation: () => ({ pathname: '/app/sites/north/submissions/sub-1', search: '', hash: '' }),
}));

import { DoiRegistrationState, RetryWithReadiness } from './DoiRegistrationState.js';
import type { RegisterDoiFetcher } from './RegisterDoiFetcher.js';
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
      retry={{ resolvesTo: 'https://north.example/dev-note', siteTitle: 'n.orth' }}
    />,
  );
}

const doi = '10.62329/abcd1234';

describe('RetryWithReadiness', () => {
  const summary = {
    contentType: 'PREPRINT' as const,
    title: 'A draft note',
    date: '2026-10-01',
    authors: [{ name: 'Count All Pebbles', type: null, decidedBy: null }],
    hasAbstract: true,
    citationCount: 0,
  };
  const details = { resolvesTo: 'https://north.example/dev-note', siteTitle: 'n.orth' };

  it('opens the Register DOI dialog when an author still needs an answer', () => {
    const html = renderToStaticMarkup(
      <RetryWithReadiness
        readiness={{
          kind: 'ready',
          prefix: '10.62329',
          warnings: [],
          summary,
        }}
        fetcher={fetcher}
        {...details}
      />,
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Retry');
    expect(html).not.toContain('name="formAction"');
  });

  it('retries in one click when nothing needs an answer', () => {
    const html = renderToStaticMarkup(
      <RetryWithReadiness
        readiness={{
          kind: 'ready',
          prefix: '10.62329',
          warnings: [],
          summary: {
            ...summary,
            authors: [{ name: 'Count All Pebbles', type: 'ORGANIZATION', decidedBy: 'site' }],
          },
        }}
        fetcher={fetcher}
        {...details}
      />,
    );
    expect(html).toContain('name="formAction"');
    expect(html).not.toContain('aria-haspopup="dialog"');
  });
});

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

  it('keeps Retry disabled while it is still checking whether an author needs an answer', () => {
    const html = renderToStaticMarkup(
      <DoiRegistrationState
        registration={{
          status: 'FAILED',
          doi,
          reason: { heading: 'Registration unsuccessful', summary: ['Try again.'] },
        }}
        canRegister
        fetcher={fetcher}
        retry={{
          resolvesTo: 'https://north.example/dev-note',
          siteTitle: 'n.orth',
          readiness: new Promise(() => {}),
        }}
      />,
    );
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*Retry<\/button>/);
    expect(html).not.toContain('name="formAction"');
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

  it('opens the help dialog for support, links Crossref status and keeps Retry', () => {
    const html = render({
      status: 'FAILED',
      doi,
      reason: {
        heading: 'Registration needs attention',
        summary: [
          'Try again, or ',
          {
            text: 'contact Curvenote support',
            support: {
              title: 'Confirm the result of a DOI registration',
              prompt: 'What happened?',
            },
          },
          '. You can also ',
          { text: "view Crossref's status", href: 'https://status.crossref.org/' },
          '.',
        ],
      },
    });
    expect(html).toContain('Registration needs attention');
    expect(html).toMatch(
      /Try again, or <button type="button"[^>]*>contact Curvenote support<\/button>\. You can also <a/,
    );
    expect(html).toContain('>view Crossref&#x27;s status</a>.');
    expect(html).toMatch(
      /href="https:\/\/status.crossref.org\/" target="_blank" rel="noopener noreferrer"/,
    );
    expect(html).not.toContain('mailto:');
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
            {
              text: 'Curvenote support',
              support: {
                title: 'Fix the Crossref connection for this Site',
                prompt: 'What happened?',
              },
            },
            ' to check the connection.',
          ],
        },
      },
      false,
    );
    expect(html).toMatch(
      /Contact <button type="button"[^>]*>Curvenote support<\/button> to check the connection\./,
    );
    expect(html).not.toContain('Retry');
  });

  it('shows a registered DOI as a link with no badge', () => {
    const html = render({ status: 'REGISTERED', doi, doiOrgPending: false });
    expect(html).toContain(`href="https://doi.org/${doi}"`);
    expect(html).not.toContain('Registered with a warning');
  });

  it('shows Crossref warning next to a registered DOI', () => {
    const html = render({
      status: 'REGISTERED',
      doi,
      warning: 'Added with conflict',
      doiOrgPending: false,
    });
    expect(html).toContain(`href="https://doi.org/${doi}"`);
    expect(html).toContain('Registered with a warning');
    expect(html).toContain('Crossref registered the DOI but reported: Added with conflict');
  });

  it('shows a disabled DOI link until doi.org knows it', () => {
    const html = render({ status: 'REGISTERED', doi, doiOrgPending: true });
    expect(html).toContain(doi);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('href=');
  });

  it('keeps Crossref warning while doi.org does not know the DOI yet', () => {
    const html = render({
      status: 'REGISTERED',
      doi,
      warning: 'Added with conflict',
      doiOrgPending: true,
    });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('href=');
    expect(html).toContain('Registered with a warning');
  });
});
