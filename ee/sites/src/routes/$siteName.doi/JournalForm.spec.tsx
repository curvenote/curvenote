// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useFetcher } from 'react-router';

const fetcherData = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('react-router', () => ({
  useFetcher: () => ({
    state: 'idle',
    data: fetcherData.current,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
  useLocation: () => ({ pathname: '/app/sites/microscopy/doi', search: '', hash: '' }),
}));

import { JournalForm } from './JournalForm.js';

const journal = {
  title: 'Elemental Microscopy',
  abbrevTitle: 'EM',
  doi: '10.69761/EM',
  issnElectronic: null,
  issnPrint: null,
  crossrefKnown: false,
};

const fetcher = () => useFetcher() as never;

describe('JournalForm', () => {
  it('posts update-journal', () => {
    const html = renderToStaticMarkup(
      <JournalForm
        journal={null}
        locked={false}
        prefix="10.69761"
        fetcher={fetcher()}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('name="intent" value="update-journal"');
    expect(html).not.toContain('name="occ"');
    expect(html).toContain('This journal will be registered with its first article.');
    expect(html).toContain('placeholder="10.69761/journal"');
  });

  it('locks title, DOI and ISSNs but not the abbreviation, and drops the new-journal warning', () => {
    const html = renderToStaticMarkup(
      <JournalForm
        journal={journal}
        locked
        prefix="10.69761"
        fetcher={fetcher()}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain(
      'These journal details are locked to keep future registrations consistent with Crossref.',
    );
    expect(html.match(/aria-label="Read-only"/g)).toHaveLength(4);
    expect(html).not.toContain('name="occ"');
    expect(html).not.toContain('registered with its first article');
    expect(html).not.toContain('placeholder="2049-3630"');
    expect(html).toContain('placeholder="—"');
  });

  it('tells a locked journal to contact Curvenote support', () => {
    const html = renderToStaticMarkup(
      <JournalForm
        journal={journal}
        locked
        prefix="10.62329"
        fetcher={fetcher()}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('>Curvenote support</button>');
    expect(html).not.toContain('mailto');
  });

  it('shows a field error next to its field', () => {
    fetcherData.current = { error: 'Enter the journal title.', field: 'title' };
    const html = renderToStaticMarkup(
      <JournalForm
        journal={null}
        locked={false}
        prefix="10.69761"
        fetcher={fetcher()}
        onCancel={() => {}}
      />,
    );
    fetcherData.current = undefined;
    expect(html).toContain('Enter the journal title.');
    expect(html).toContain('aria-describedby="doi-journal-title-error"');
    expect(html).toContain('id="doi-journal-title-error"');
  });
});
