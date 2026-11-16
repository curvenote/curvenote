// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined,
  reset: vi.fn(),
  submit: vi.fn(),
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));

vi.mock('react-router', () => ({ useFetcher: () => fetcher }));

import { DoiSiteTypeCard } from './DoiSiteTypeCard.js';

const journal = {
  title: 'Elemental Microscopy',
  abbrevTitle: 'EM',
  doi: '10.69761/EM',
  issnElectronic: '2049-3630',
  issnPrint: null,
  crossrefKnown: true,
};
const base = {
  locked: false,
  onCurvenotePrefix: false,
  prefix: '10.69761',
  siteTitle: 'Elemental Microscopy Journal',
  journalKinds: [] as string[],
};

const disabledItem = (id: string) =>
  new RegExp(`<button[^>]*\\sdisabled=""[^>]*id="doi-site-type-${id}"`);

describe('DoiSiteTypeCard', () => {
  it('says the journal is locked once it is', () => {
    const locked = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} locked />);
    expect(locked).toContain(
      'Title, DOI and ISSNs are locked because Crossref has received a Journal Article in this journal.',
    );
    expect(locked).not.toContain('lock once the first Journal Article is registered');
    const unlocked = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} />);
    expect(unlocked).toContain(
      'Title, DOI and ISSNs lock once the first Journal Article is registered.',
    );
  });

  it('shows a Site without a journal as a General Site', () => {
    const html = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={null} />);
    expect(html).toMatch(/<button[^>]*aria-checked="true"[^>]*id="doi-site-type-basic"/);
    expect(html).toContain('<h2>Site type</h2>');
    expect(html).toContain('How will you use this Site?');
    expect(html).toContain('General Site');
    expect(html).toContain(
      'Publish and share content from a lab, research group, or organization.',
    );
    expect(html).toContain('Publish journal articles and preprints. Requires journal details.');
    expect(html).toContain('The Site type can&#x27;t be changed');
    expect(html).not.toContain('Edit Crossref journal');
  });

  it('summarizes the saved journal', () => {
    const html = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} />);
    expect(html).toContain('Elemental Microscopy');
    expect(html).toContain('(EM)');
    expect(html).toContain('2049-3630');
    expect(html).not.toContain('Matches Crossref record');
    expect(html).toMatch(/<button[^>]*>Edit Crossref journal<\/button>/);
    expect(html).not.toContain('View / edit journal');
  });

  it('keeps the note about the fixed Site type right below the options', () => {
    const html = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} />);
    const note = html.indexOf('can&#x27;t be changed once Crossref has received a Journal Article');
    expect(note).toBeGreaterThan(html.indexOf('id="doi-site-type-journal"'));
    expect(note).toBeLessThan(html.indexOf('Elemental Microscopy'));
  });

  it('fixes the Site type once a Journal Article is registered', () => {
    const locked = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} locked />);
    expect(locked).toMatch(disabledItem('basic'));
    const unlocked = renderToStaticMarkup(<DoiSiteTypeCard {...base} journal={journal} />);
    expect(unlocked).not.toMatch(disabledItem('basic'));
  });

  it('keeps the Site a Journal while a Kind is mapped to Journal Article, naming it', () => {
    const html = renderToStaticMarkup(
      <DoiSiteTypeCard {...base} journal={journal} journalKinds={['Computational Article']} />,
    );
    expect(html).toMatch(disabledItem('basic'));
    expect(html).toContain('Map these Kinds to another type first: Computational Article.');
  });

  it('holds General Site only while the Site has a journal', () => {
    const html = renderToStaticMarkup(
      <DoiSiteTypeCard {...base} journal={null} journalKinds={['Computational Article']} />,
    );
    expect(html).not.toMatch(disabledItem('basic'));
    expect(html).not.toContain('Map these Kinds to another type first');
  });

  it('offers Journal on Curvenote’s prefix too', () => {
    const html = renderToStaticMarkup(
      <DoiSiteTypeCard {...base} journal={null} onCurvenotePrefix />,
    );
    expect(html).toContain('id="doi-site-type-journal"');
    expect(html).not.toMatch(disabledItem('journal'));
    expect(html).not.toContain('Contact Sales');
  });
});

describe('DoiSiteTypeCard, opening the journal modal', () => {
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
    fetcher.reset.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const button = (selector: string, text?: string) =>
    [...container.querySelectorAll<HTMLButtonElement>(selector)].find(
      (el) => !text || el.textContent === text,
    );

  it('clears an old save result when the admin chooses Journal', () => {
    act(() => root.render(<DoiSiteTypeCard {...base} journal={null} />));
    act(() => button('button#doi-site-type-journal')?.click());
    expect(document.body.querySelector('[role="dialog"] h2')?.textContent).toBe(
      'Connect your Crossref journal',
    );
    expect(document.body.textContent).toContain(
      'Elemental Microscopy Journal publishes as a journal on Crossref. Find it, and new articles will be registered under it.',
    );
    expect(fetcher.reset).toHaveBeenCalledOnce();
  });

  it('says in the journal modal that the journal sits under Curvenote’s prefix', () => {
    act(() => root.render(<DoiSiteTypeCard {...base} journal={null} onCurvenotePrefix />));
    act(() => button('button#doi-site-type-journal')?.click());
    expect(document.body.textContent).toContain(
      "Elemental Microscopy Journal publishes as a journal on Crossref, under Curvenote's Crossref prefix. Find it, and new articles will be registered under it.",
    );
  });

  it('clears an old save result when the admin opens the saved journal', () => {
    act(() => root.render(<DoiSiteTypeCard {...base} journal={journal} />));
    act(() => button('button', 'Edit Crossref journal')?.click());
    expect(document.body.querySelector('[role="dialog"] h2')?.textContent).toBe(
      'Edit Crossref journal',
    );
    expect(fetcher.reset).toHaveBeenCalledOnce();
  });
});
