// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

const search = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as unknown,
  submit: vi.fn(),
}));
const save = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as unknown,
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));

vi.mock('react-router', () => ({
  useFetcher: () => search,
  useLocation: () => ({ pathname: '/app/sites/coastal/doi', search: '', hash: '' }),
}));

import { CrossrefJournalSearch } from './CrossrefJournalSearch.js';

const openNotes = {
  title: 'OpenNotes: Journal of Small Open Research Notes',
  doi: '10.62329/ntcn7423',
  issnElectronic: null,
  issnPrint: null,
  takenByOtherSite: false,
};
const saved = {
  title: openNotes.title,
  abbrevTitle: 'SciUX',
  doi: openNotes.doi,
  issnElectronic: null,
  issnPrint: null,
  crossrefKnown: true,
};

const coastal = {
  title: 'Coastal Ecology Letters',
  doi: null,
  issnElectronic: '2768-4512',
  issnPrint: null,
  takenByOtherSite: false,
};
const savedCoastal = {
  title: coastal.title,
  abbrevTitle: null,
  doi: null,
  issnElectronic: '2768-4512',
  issnPrint: null,
  crossrefKnown: true,
};

type Props = Parameters<typeof CrossrefJournalSearch>[0];

const element = (overrides: Partial<Props> = {}) => (
  <CrossrefJournalSearch
    journal={null}
    siteTitle="OpenNotes Journal"
    prefix="10.62329"
    fetcher={save as never}
    onCancel={() => {}}
    onSetUpNew={() => {}}
    {...overrides}
  />
);

function render(data: unknown, overrides: Partial<Props> = {}) {
  search.data = data;
  try {
    return renderToStaticMarkup(element(overrides));
  } finally {
    search.data = undefined;
  }
}

describe('CrossrefJournalSearch', () => {
  it('starts with the Site title as the query', () => {
    expect(render(undefined)).toMatch(/id="doi-journal-search"[^>]*value="OpenNotes Journal"/);
  });

  it('starts with the saved journal title when editing', () => {
    expect(render(undefined, { journal: saved })).toMatch(
      /id="doi-journal-search"[^>]*value="OpenNotes: Journal of Small Open Research Notes"/,
    );
  });

  it('lists a match with its DOI and ISSNs', () => {
    const html = render({ matches: [openNotes] });
    expect(html).toContain('1 journal found');
    expect(html).toContain('OpenNotes: Journal of Small Open Research Notes');
    expect(html).toContain('10.62329/ntcn7423');
    expect(html).not.toContain('No ISSN');
  });

  it('searches by name, DOI or ISSN', () => {
    expect(render(undefined)).toContain('Search Crossref by journal name, DOI or ISSN');
  });

  it('lists a journal without DOI by its ISSN, and saves it with no DOI', () => {
    const html = render({ matches: [coastal] }, { journal: savedCoastal });
    expect(html).toContain('ISSN 2768-4512 (electronic)');
    expect(html).not.toContain('Journal DOI');
    expect(html).toMatch(/data-state="checked"[^>]*value="2768-4512"/);
    expect(html).toContain('name="doi" value=""');
    expect(html).toContain('name="issnElectronic" value="2768-4512"');
    expect(html).toContain(
      'The journal title and ISSNs can&#x27;t be changed after your first article is registered.',
    );
  });

  it('shows why a picked journal was refused', () => {
    save.data = { error: 'This ISSN is already used by another Site.', field: 'journalIds' };
    try {
      expect(render({ matches: [coastal] }, { journal: savedCoastal })).toContain(
        'This ISSN is already used by another Site.',
      );
    } finally {
      save.data = undefined;
    }
  });

  it('disables a journal DOI under another prefix', () => {
    const html = render({ matches: [{ ...openNotes, outsidePrefix: true }] });
    expect(html).toContain('Registered under another prefix');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*value="10.62329\/ntcn7423"/);
  });

  it('disables a match another Site uses', () => {
    const html = render({ matches: [{ ...openNotes, takenByOtherSite: true }] });
    expect(html).toContain('Used by another Site');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*value="10.62329\/ntcn7423"/);
  });

  it('picks the saved journal and keeps its abbreviation', () => {
    const html = render({ matches: [openNotes] }, { journal: saved });
    expect(html).toMatch(/data-state="checked"[^>]*value="10.62329\/ntcn7423"/);
    expect(html).toMatch(/name="abbrevTitle"[^>]*value="SciUX"/);
    expect(html).toContain('name="intent" value="update-journal"');
    expect(html).toContain('name="title" value="OpenNotes: Journal of Small Open Research Notes"');
    expect(html).toContain('name="doi" value="10.62329/ntcn7423"');
    expect(html).toContain('name="issnElectronic" value=""');
  });

  it('picks the only journal found, ready to save', () => {
    const html = render({ matches: [coastal] });
    expect(html).toMatch(/data-state="checked"[^>]*value="2768-4512"/);
    expect(html).toContain('name="issnElectronic" value="2768-4512"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Use this journal<\/button>/);
  });

  it('leaves the only journal found unpicked when this Site can’t use it', () => {
    const html = render({ matches: [{ ...coastal, takenByOtherSite: true }] });
    expect(html).not.toContain('name="intent" value="update-journal"');
  });

  it('offers nothing to save before a journal is picked', () => {
    const html = render({ matches: [openNotes, coastal] });
    expect(html).not.toContain('name="intent" value="update-journal"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Use this journal<\/button>/);
  });

  it('says when no journal under the prefix matches', () => {
    expect(render({ matches: [] })).toContain(
      'No journals under 10.62329 match “OpenNotes Journal”.',
    );
  });

  it('keeps the way out when Crossref is unavailable', () => {
    const error = 'Crossref is unavailable, try again later. Nothing was saved.';
    const html = render({ error });
    expect(html).toContain(error);
    expect(html).toContain('My journal isn&#x27;t on Crossref yet');
  });

  it('says it is searching, with no ellipsis', () => {
    search.state = 'loading';
    try {
      expect(render(undefined)).toContain('>Searching Crossref</p>');
    } finally {
      search.state = 'idle';
    }
  });

  it('warns that a picked journal locks with the first article', () => {
    expect(render({ matches: [openNotes] }, { journal: saved })).toContain(
      'The journal title, DOI and ISSNs can&#x27;t be changed after your first article is registered.',
    );
  });

  it('holds the lock warning until a journal is picked', () => {
    expect(render({ matches: [openNotes, coastal] })).not.toContain('can&#x27;t be changed');
  });

  it('checks the saved journal when Crossref answers its DOI in another case', () => {
    const html = render(
      { matches: [openNotes] },
      { journal: { ...saved, doi: '10.62329/NTCN7423' } },
    );
    expect(html).toMatch(/data-state="checked"[^>]*value="10.62329\/ntcn7423"/);
  });

  it('keeps the saved journal editable when Crossref is unavailable', () => {
    const error = 'Crossref is unavailable, try again later. Nothing was saved.';
    const html = render({ error }, { journal: saved });
    expect(html).toMatch(/data-state="checked"[^>]*value="10.62329\/ntcn7423"/);
    expect(html).toMatch(/name="abbrevTitle"[^>]*value="SciUX"/);
  });

  it('picks the not-on-Crossref option for a journal saved without Crossref', () => {
    const html = render({ matches: [] }, { journal: { ...saved, crossrefKnown: false } });
    expect(html).toMatch(/data-state="checked"[^>]*value="new"/);
    expect(html).toContain('Continue without a journal');
  });
});

describe('CrossrefJournalSearch, open', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  beforeEach(() => {
    vi.useFakeTimers();
    search.submit.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const typeInto = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const searchInput = () => container.querySelector<HTMLInputElement>('#doi-journal-search')!;

  it('searches the Site title on open, then the last thing typed', () => {
    act(() => root.render(element()));
    act(() => vi.advanceTimersByTime(300));
    expect(search.submit).toHaveBeenCalledWith(
      { intent: 'search-journal', query: 'OpenNotes Journal' },
      { method: 'POST' },
    );
    act(() => typeInto(searchInput(), 'Science'));
    act(() => typeInto(searchInput(), 'OpenNotes: Journal'));
    act(() => vi.advanceTimersByTime(300));
    expect(search.submit).toHaveBeenCalledTimes(2);
    expect(search.submit).toHaveBeenLastCalledWith(
      { intent: 'search-journal', query: 'OpenNotes: Journal' },
      { method: 'POST' },
    );
  });

  it('sends nothing for a cleared query', () => {
    act(() => root.render(element()));
    act(() => typeInto(searchInput(), '   '));
    act(() => vi.advanceTimersByTime(300));
    expect(search.submit).not.toHaveBeenCalled();
  });

  it('continues without a journal, keeping a typed DOI', () => {
    const onSetUpNew = vi.fn();
    act(() => root.render(element({ onSetUpNew })));
    act(() => typeInto(searchInput(), 'https://doi.org/10.62329/abcd1234'));
    act(() => container.querySelector<HTMLButtonElement>('button[value="new"]')?.click());
    const next = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Continue without a journal',
    );
    act(() => next?.click());
    expect(onSetUpNew).toHaveBeenCalledWith({ doi: '10.62329/abcd1234' });
  });

  it('continues without a journal, keeping a typed ISSN', () => {
    const onSetUpNew = vi.fn();
    act(() => root.render(element({ onSetUpNew })));
    act(() => typeInto(searchInput(), '27684512'));
    act(() => container.querySelector<HTMLButtonElement>('button[value="new"]')?.click());
    const next = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Continue without a journal',
    );
    act(() => next?.click());
    expect(onSetUpNew).toHaveBeenCalledWith({ issnElectronic: '2768-4512' });
  });
});
