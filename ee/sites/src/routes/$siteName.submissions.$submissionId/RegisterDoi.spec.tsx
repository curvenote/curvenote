// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router', () => ({
  Await: () => null,
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
  useLocation: () => ({ pathname: '/app/sites/microscopy/submissions/s1', search: '', hash: '' }),
}));

import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import type { DepositIssue } from '../../backend/deposit/types.js';
import type { RegisterDoiFetcher } from './DoiRow.js';
import { RegisterDoiState } from './RegisterDoi.js';

function render(readiness: DoiReadiness) {
  return renderToStaticMarkup(
    <RegisterDoiState
      readiness={readiness}
      resolvesTo="the work"
      canRegister
      fetcher={{} as RegisterDoiFetcher}
    />,
  );
}

describe('RegisterDoiState', () => {
  it('asks to publish a submission that is not published yet', () => {
    expect(render({ kind: 'not_published' })).toContain(
      'Publish this submission to register a DOI.',
    );
  });

  it('explains that a rejected submission must be accepted and published first', () => {
    const html = render({ kind: 'rejected' });
    expect(html).toContain(
      'This submission must be accepted and published before a DOI can be registered.',
    );
    expect(html).not.toContain('Publish this submission');
    expect(html).not.toContain('<button');
  });

  it('explains that DOIs are not available for the collection workflow', () => {
    const html = render({ kind: 'unsupported_workflow' });
    expect(html).toContain(
      'DOI registration is not available for the workflow this collection uses.',
    );
    expect(html).not.toContain('<button');
  });

  it('offers Curvenote support as a button when the Site has no domain', () => {
    const issue = { severity: 'blocking', code: 'site_url_missing', message: '' };
    const html = render({ kind: 'blocked', issues: [issue as DepositIssue] });
    expect(html).toContain('DOIs need a domain for this Site');
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Contact Curvenote support<\/button>/);
    expect(html).not.toContain('mailto');
  });
});
