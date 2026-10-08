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
  data: undefined as unknown,
  reset: vi.fn(),
  Form: ({ children, ...props }: { children?: ReactNode }) => <form {...props}>{children}</form>,
}));

vi.mock('react-router', () => ({
  useFetcher: () => fetcher,
  useLocation: () => ({ pathname: '/app/sites/microscopy/doi', search: '', hash: '' }),
}));

import { JournalSetup } from './JournalSetup.js';

const journal = {
  title: 'Elemental Microscopy',
  abbrevTitle: 'EM',
  doi: '10.69761/EM',
  issnElectronic: '2049-3630',
  issnPrint: null,
  crossrefKnown: false,
};

type Props = Parameters<typeof JournalSetup>[0];

const setup = (overrides: Partial<Props> = {}) => (
  <JournalSetup
    journal={null}
    locked={false}
    prefix="10.69761"
    owner="Microscopy Society of America"
    onCurvenotePrefix={false}
    fetcher={fetcher as never}
    onCancel={() => {}}
    {...overrides}
  />
);

const render = (overrides: Partial<Props> = {}) => renderToStaticMarkup(setup(overrides));

describe('JournalSetup', () => {
  it('says a locked journal is registered under Curvenote’s prefix', () => {
    const html = render({ journal, locked: true, onCurvenotePrefix: true, prefix: '10.62329' });
    expect(html).toContain('This journal is registered under Curvenote&#x27;s Crossref prefix.');
    expect(html).not.toContain('will be registered under');
  });

  it('starts a new setup on the lookup', () => {
    const html = render();
    expect(html).toContain('name="intent" value="lookup-journal"');
    expect(html).not.toContain('name="title"');
    expect(html).toContain('Is this journal already registered with Crossref?');
    expect(html).toMatch(/data-state="checked"[^>]*value="registered"/);
  });

  it('reopens a journal saved without Crossref on the form', () => {
    const html = render({ journal });
    expect(html).toMatch(/name="title"[^>]*value="Elemental Microscopy"/);
    expect(html).not.toContain('value="lookup-journal"');
    expect(html).toMatch(/data-state="checked"[^>]*value="new"/);
  });

  it('reopens a journal saved from Crossref on the found panel', () => {
    const html = render({ journal: { ...journal, crossrefKnown: true } });
    expect(html).toContain('We found this journal at Crossref:');
    expect(html).toMatch(/data-state="checked"[^>]*value="registered"/);
  });

  it('offers no path choice once locked, only the locked form', () => {
    const html = render({ journal: { ...journal, crossrefKnown: true }, locked: true });
    expect(html).not.toContain('Is this journal already registered with Crossref?');
    expect(html).not.toContain('value="lookup-journal"');
    expect(html).toContain(
      'These journal details are locked to keep future registrations consistent with Crossref.',
    );
    expect(html).toMatch(/name="title"[^>]*value="Elemental Microscopy"/);
  });

  it('offers the lookup on Curvenote’s prefix too, warning about a later move', () => {
    const html = render({ onCurvenotePrefix: true, prefix: '10.62329' });
    expect(html).toContain('Is this journal already registered with Crossref?');
    expect(html).toContain('value="lookup-journal"');
    expect(html).toContain('registered under Curvenote&#x27;s Crossref prefix');
    expect(html).toContain('Crossref support has to transfer the journal');
    expect(render()).not.toContain('Curvenote&#x27;s Crossref prefix');
  });
});

describe('JournalSetup, open', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const mount = (overrides: Partial<Props> = {}) => {
    act(() => root.render(setup(overrides)));
  };

  const typeInto = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('sets up a journal Crossref does not have as new, keeping its DOI', () => {
    mount();
    const doi = container.querySelector<HTMLInputElement>('#doi-journal-lookup');
    act(() => typeInto(doi!, '10.69761/EM'));
    act(() => {
      doi!.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    fetcher.data = { found: null };
    mount();
    expect(container.textContent).toContain('Crossref has no journal at 10.69761/EM.');
    const setUpNew = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Set it up as a new journal',
    );
    act(() => setUpNew?.click());
    fetcher.data = undefined;
    expect(container.innerHTML).toMatch(/data-state="checked"[^>]*value="new"/);
    expect(container.querySelector<HTMLInputElement>('#doi-journal-doi')?.value).toBe(
      '10.69761/EM',
    );
  });

  it('clears an old save result when the admin changes path', () => {
    fetcher.reset.mockClear();
    mount();
    act(() => container.querySelector<HTMLButtonElement>('button[value="new"]')?.click());
    expect(container.querySelector('input[name="title"]')).not.toBeNull();
    expect(fetcher.reset).toHaveBeenCalledOnce();
  });

  it('keeps a save in flight when the admin changes path', () => {
    fetcher.reset.mockClear();
    fetcher.state = 'submitting';
    try {
      mount();
      act(() => container.querySelector<HTMLButtonElement>('button[value="new"]')?.click());
      expect(container.querySelector('input[name="title"]')).not.toBeNull();
      expect(fetcher.reset).not.toHaveBeenCalled();
    } finally {
      fetcher.state = 'idle';
    }
  });
});
