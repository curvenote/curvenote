// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router', () => ({
  Await: () => null,
  Link: ({ children, to }: { children?: ReactNode; to?: string }) => <a href={to}>{children}</a>,
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
  useLocation: () => ({ pathname: '/app/sites/opennotes/submissions/s1', search: '', hash: '' }),
}));

import type { DoiReadiness } from '../../backend/deposit/readiness.server.js';
import type { DepositIssue } from '../../backend/deposit/types.js';
import { HeaderDoiAction } from './HeaderRegisterDoi.js';

function blocked(code: string): DoiReadiness {
  return { kind: 'blocked', issues: [{ severity: 'blocking', code, message: '' } as DepositIssue] };
}

const setupUrl = '/app/sites/opennotes/doi?submission=s1';
const details = { resolvesTo: 'the work', siteTitle: 'OpenNotes Journal', setupUrl };

describe('HeaderDoiAction', () => {
  it('offers to set up DOIs to register the article when the site is not set up', () => {
    const html = renderToStaticMarkup(
      <HeaderDoiAction readiness={blocked('site_not_active')} canRegister details={details} />,
    );
    expect(html).toContain('Set up DOIs to register this article');
    expect(html).toContain(`href="${setupUrl}"`);
  });

  it('offers nothing to someone who cannot open DOI Registration', () => {
    const html = renderToStaticMarkup(
      <HeaderDoiAction
        readiness={blocked('site_not_active')}
        canRegister={false}
        details={{ ...details, setupUrl: undefined }}
      />,
    );
    expect(html).toBe('');
  });

  it('offers nothing for a journal setup problem', () => {
    const html = renderToStaticMarkup(
      <HeaderDoiAction
        readiness={blocked('journal_not_configured')}
        canRegister
        details={details}
      />,
    );
    expect(html).toBe('');
  });
});
