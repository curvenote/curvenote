// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RequestHelpDialog } from './RequestHelpDialog.js';

const fetcherKeys: (string | undefined)[] = [];

vi.mock('react-router', () => ({
  useFetcher: ({ key }: { key?: string } = {}) => {
    fetcherKeys.push(key);
    return { state: 'idle', data: undefined, submit: () => {} };
  },
  useLocation: () => ({ pathname: '/app/works', search: '', hash: '' }),
}));

// Radix renders dialogs in a portal, which renders nothing on the server, so render inline.
vi.mock('./ui/dialogs/index.js', () => ({
  SimpleDialog: ({ title, children, footer }: Record<string, ReactNode>) => (
    <div>
      {title}
      {children}
      {footer}
    </div>
  ),
}));

describe('RequestHelpDialog', () => {
  it('starts with an empty message by default', () => {
    const html = renderToStaticMarkup(
      <RequestHelpDialog orcid="0000-0001" open onOpenChange={() => {}} />,
    );
    expect(html).toMatch(/<textarea[^>]*id="helpMessage"[^>]*><\/textarea>/);
  });

  it('starts with the default message when one is given', () => {
    const html = renderToStaticMarkup(
      <RequestHelpDialog
        orcid="0000-0001"
        open
        onOpenChange={() => {}}
        defaultMessage="Hi, I'd like access to create and upload works."
      />,
    );
    expect(html).toContain('Hi, I&#x27;d like access to create and upload works.</textarea>');
  });

  it('keys its fetcher by orcid unless given a key of its own', () => {
    fetcherKeys.length = 0;
    renderToStaticMarkup(<RequestHelpDialog orcid="0000-0001" open onOpenChange={() => {}} />);
    renderToStaticMarkup(
      <RequestHelpDialog
        orcid="0000-0001"
        open
        onOpenChange={() => {}}
        fetcherKey="help-request-create-work"
      />,
    );
    expect(fetcherKeys).toEqual(['help-request-general-0000-0001', 'help-request-create-work']);
  });
});
