// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useFetcher } from 'react-router';

const lookupData = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('react-router', () => ({
  useFetcher: () => ({
    state: 'idle',
    data: lookupData.current,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
}));

import { CrossrefJournalLookup } from './CrossrefJournalLookup.js';

const fetcher = () => useFetcher() as never;

const found = {
  title: 'Elemental Microscopy',
  doi: '10.69761/EM',
  issnElectronic: '2049-3630',
  issnPrint: null,
};
const unsaved = {
  title: 'Elemental Microscopy',
  abbrevTitle: '',
  doi: 'https://doi.org/10.69761/EM',
  issnElectronic: null,
  issnPrint: null,
  crossrefKnown: false,
};
const props = {
  journal: null,
  owner: 'Microscopy Society of America' as string | null,
  prefix: '10.69761',
  onCancel: () => {},
};

describe('CrossrefJournalLookup', () => {
  it('asks for the DOI and offers nothing to save before a lookup', () => {
    const html = renderToStaticMarkup(<CrossrefJournalLookup {...props} fetcher={fetcher()} />);
    expect(html).toContain('name="intent" value="lookup-journal"');
    expect(html).not.toContain('Use this journal');
    expect(html).toMatch(/<button[^>]*>Cancel<\/button>/);
  });

  it('shows Crossref’s record read-only and saves it with the abbreviation', () => {
    lookupData.current = { found };
    const html = renderToStaticMarkup(
      <CrossrefJournalLookup {...props} journal={unsaved} fetcher={fetcher()} />,
    );
    lookupData.current = undefined;
    expect(html).toContain('We found this journal at Crossref:');
    expect(html).toContain('Microscopy Society of America · 10.69761');
    expect(html).toContain('name="title" value="Elemental Microscopy"');
    expect(html).toContain('name="issnElectronic" value="2049-3630"');
    expect(html).toContain('name="issnPrint" value=""');
    expect(html).toContain('name="abbrevTitle"');
    expect(html).toContain('Use this journal');
    expect(html.match(/>Cancel<\/button>/g)).toHaveLength(1);
  });

  it('ties a save error on the abbreviation to its input', () => {
    lookupData.current = { found, ok: false, field: 'abbrevTitle', error: 'Too long.' };
    const html = renderToStaticMarkup(
      <CrossrefJournalLookup {...props} journal={unsaved} fetcher={fetcher()} />,
    );
    lookupData.current = undefined;
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="doi-journal-found-abbrev-error"');
    expect(html).toMatch(/<p id="doi-journal-found-abbrev-error"[^>]*>Too long\.<\/p>/);
  });

  it('shows an em dash when the prefix owner is unknown', () => {
    lookupData.current = { found };
    const html = renderToStaticMarkup(
      <CrossrefJournalLookup {...props} journal={unsaved} owner={null} fetcher={fetcher()} />,
    );
    lookupData.current = undefined;
    expect(html).toContain('<dt>Owner</dt><dd class="text-right">—</dd>');
  });

  it('hides the found journal when the DOI field names another one', () => {
    lookupData.current = { found: { ...found, doi: '10.69761/other' } };
    const html = renderToStaticMarkup(
      <CrossrefJournalLookup {...props} journal={unsaved} fetcher={fetcher()} />,
    );
    lookupData.current = undefined;
    expect(html).not.toContain('We found this journal at Crossref:');
    expect(html).not.toContain('Use this journal');
  });

  it('shows a journal saved from Crossref as found when reopened', () => {
    const html = renderToStaticMarkup(
      <CrossrefJournalLookup
        {...props}
        journal={{ ...found, abbrevTitle: 'EM', crossrefKnown: true }}
        fetcher={fetcher()}
      />,
    );
    expect(html).toContain('We found this journal at Crossref:');
    expect(html).not.toContain('name="occ"');
  });
});
