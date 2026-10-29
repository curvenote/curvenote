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
import { RegisterDoiState } from './RegisterDoi.js';

function render(readiness: DoiReadiness, canRegister = true) {
  return renderToStaticMarkup(
    <RegisterDoiState
      readiness={readiness}
      resolvesTo="the work"
      siteTitle="OpenNotes Journal"
      canRegister={canRegister}
    />,
  );
}

function blocking(code: string): DepositIssue {
  return { severity: 'blocking', code, message: `${code} message` };
}

const ready: Extract<DoiReadiness, { kind: 'ready' }> = {
  kind: 'ready',
  prefix: '10.62329',
  warnings: [],
  summary: {
    contentType: 'PREPRINT',
    title: 'A paper',
    date: '2026-10-01',
    authors: [],
    hasAbstract: false,
    citationCount: 0,
  },
};

const disabledRegister = /<button[^>]*disabled=""[^>]*>.*Register DOI<\/button>/;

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

  it('shows a member a ready work as not registered, with a disabled Register DOI', () => {
    const html = render(ready, false);
    expect(html).toContain('Not registered');
    expect(html).toMatch(disabledRegister);
    expect(html).toContain('A site admin can register the DOI.');
  });

  it('asks a member to get DOIs turned on for a kind without them', () => {
    const html = render({ kind: 'blocked', issues: [blocking('kind_not_eligible')] }, false);
    expect(html).toContain('Not registered');
    expect(html).toMatch(disabledRegister);
    expect(html).toContain('Ask a site admin to turn on DOIs for this kind.');
  });

  it('offers Register DOI after a Not registered status for a ready work', () => {
    const html = render(ready);
    expect(html).toContain('Not registered');
    expect(html).toContain('Register DOI');
    expect(html).not.toMatch(disabledRegister);
  });

  it('offers Register DOI when the kind can be turned on with a ready type', () => {
    const html = render({
      kind: 'enable_kind',
      kindTitle: 'Post',
      options: [{ contentType: 'PREPRINT', readiness: ready }],
    });
    expect(html).toContain('Not registered');
    expect(html).toContain('Register DOI');
    expect(html).not.toMatch(disabledRegister);
  });

  it('shows the other blockers, without Register DOI, when no type is ready', () => {
    const html = render({
      kind: 'enable_kind',
      kindTitle: 'Post',
      options: [
        {
          contentType: 'PREPRINT',
          readiness: { kind: 'blocked', issues: [blocking('missing_title')] },
        },
      ],
    });
    expect(html).toContain('Add a title to register a DOI.');
    expect(html).not.toContain('<button');
  });
});
