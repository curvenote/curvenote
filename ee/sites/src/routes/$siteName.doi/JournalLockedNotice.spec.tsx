// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router', () => ({
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
  useLocation: () => ({ pathname: '/app/sites/microscopy/doi', search: '', hash: '' }),
}));

import { JournalLockedNotice } from './JournalLockedNotice.js';

describe('JournalLockedNotice', () => {
  it('explains the lock and offers Curvenote support as a button, not a mail link', () => {
    const html = renderToStaticMarkup(<JournalLockedNotice />);
    expect(html).toContain(
      'These journal details are locked to keep future registrations consistent with Crossref.',
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Curvenote support<\/button>/);
    expect(html).toContain('if you need a correction.');
    expect(html).not.toContain('mailto');
    expect(html).not.toContain('Crossref support');
  });
});
