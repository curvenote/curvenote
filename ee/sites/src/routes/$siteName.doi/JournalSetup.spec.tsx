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
  submit: vi.fn(),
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
    siteTitle="Elemental Microscopy Journal"
    fetcher={fetcher as never}
    onCancel={() => {}}
    {...overrides}
  />
);

const render = (overrides: Partial<Props> = {}) => renderToStaticMarkup(setup(overrides));

describe('JournalSetup', () => {
  it('starts a new setup on the search, with the Site title', () => {
    const html = render();
    expect(html).toMatch(/id="doi-journal-search"[^>]*value="Elemental Microscopy Journal"/);
    expect(html).not.toContain('name="title"');
  });

  it('reopens a journal saved without Crossref on the search, not-on-Crossref picked', () => {
    const html = render({ journal });
    expect(html).toMatch(/id="doi-journal-search"[^>]*value="Elemental Microscopy"/);
    expect(html).toMatch(/data-state="checked"[^>]*value="new"/);
  });

  it('reopens a journal saved from Crossref on the search, with its title', () => {
    const html = render({ journal: { ...journal, crossrefKnown: true } });
    expect(html).toMatch(/id="doi-journal-search"[^>]*value="Elemental Microscopy"/);
  });

  it('offers no search once locked, only the locked form', () => {
    const html = render({ journal: { ...journal, crossrefKnown: true }, locked: true });
    expect(html).not.toContain('id="doi-journal-search"');
    expect(html).toContain(
      'These journal details are locked to keep future registrations consistent with Crossref.',
    );
    expect(html).toMatch(/name="title"[^>]*value="Elemental Microscopy"/);
  });

  it('offers the search on Curvenote’s prefix too', () => {
    expect(render({ prefix: '10.62329' })).toContain('id="doi-journal-search"');
  });
});

describe('JournalSetup, open', () => {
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

  const continueWithoutJournal = () => {
    act(() => container.querySelector<HTMLButtonElement>('button[value="new"]')?.click());
    const next = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Continue without a journal',
    );
    act(() => next?.click());
  };

  it('sets up a journal Crossref does not have as new, keeping its DOI', () => {
    mount();
    const search = container.querySelector<HTMLInputElement>('#doi-journal-search');
    act(() => typeInto(search!, '10.69761/EM'));
    continueWithoutJournal();
    expect(container.querySelector('#doi-journal-search')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('#doi-journal-doi')?.value).toBe(
      '10.69761/EM',
    );
  });

  it('clears an old save result when the admin continues without a journal', () => {
    fetcher.reset.mockClear();
    mount();
    continueWithoutJournal();
    expect(container.querySelector('input[name="title"]')).not.toBeNull();
    expect(fetcher.reset).toHaveBeenCalledOnce();
  });

  it('keeps a save in flight when the admin continues without a journal', () => {
    fetcher.reset.mockClear();
    fetcher.state = 'submitting';
    try {
      mount();
      continueWithoutJournal();
      expect(container.querySelector('input[name="title"]')).not.toBeNull();
      expect(fetcher.reset).not.toHaveBeenCalled();
    } finally {
      fetcher.state = 'idle';
    }
  });

  it('reopens a journal saved without Crossref on its form after continuing', () => {
    mount({ journal });
    const next = [...container.querySelectorAll('button')].find(
      (el) => el.textContent === 'Continue without a journal',
    );
    act(() => next?.click());
    expect(container.querySelector<HTMLInputElement>('#doi-journal-doi')?.value).toBe(
      '10.69761/EM',
    );
  });

  it('keeps the abbreviation typed in the form when it switches to Crossref’s journal', () => {
    mount({ prefix: '10.55120' });
    continueWithoutJournal();
    const abbrev = container.querySelector<HTMLInputElement>('#doi-journal-abbrevTitle');
    act(() => typeInto(abbrev!, 'Coast. Ecol. Lett.'));
    Object.assign(fetcher, {
      data: {
        error: 'Crossref already has a journal with ISSN 2768-4512.',
        field: 'journalIds',
        matches: [
          {
            title: 'Coastal Ecology Letters',
            doi: '10.55120/coastal-ecol',
            issnElectronic: '2768-4512',
            issnPrint: null,
            takenByOtherSite: false,
          },
        ],
      },
    });
    try {
      mount({ prefix: '10.55120' });
      expect(container.querySelector<HTMLInputElement>('#doi-journal-search-abbrev')?.value).toBe(
        'Coast. Ecol. Lett.',
      );
    } finally {
      fetcher.data = undefined;
    }
  });

  it('shows Crossref’s notice once, not again as a save error', () => {
    mount({ prefix: '10.55120' });
    continueWithoutJournal();
    fetcher.reset.mockImplementationOnce(() => {
      fetcher.data = undefined;
    });
    fetcher.data = {
      error: 'Crossref already has a journal with ISSN 2768-4512.',
      field: 'journalIds',
      matches: [
        {
          title: 'Coastal Ecology Letters',
          doi: '10.55120/coastal-ecol',
          issnElectronic: '2768-4512',
          issnPrint: null,
          takenByOtherSite: false,
        },
      ],
    };
    try {
      mount({ prefix: '10.55120' });
      expect(container.textContent?.split('Crossref already has a journal')).toHaveLength(2);
      expect(container.querySelector('#doi-journal-search-abbrev-error')).toBeNull();
    } finally {
      fetcher.data = undefined;
    }
  });

  it('switches a refused save to the journal Crossref has, and back to the form', () => {
    fetcher.reset.mockClear();
    mount({ prefix: '10.55120' });
    continueWithoutJournal();
    fetcher.data = {
      error: 'Crossref already has a journal with ISSN 2768-4512.',
      field: 'journalIds',
      matches: [
        {
          title: 'Coastal Ecology Letters',
          doi: '10.55120/coastal-ecol',
          issnElectronic: '2768-4512',
          issnPrint: null,
          takenByOtherSite: false,
        },
      ],
    };
    try {
      mount({ prefix: '10.55120' });
      expect(container.textContent).toContain(
        'Crossref already has a journal with ISSN 2768-4512.',
      );
      expect(container.querySelector('#doi-journal-search')).toBeNull();
      fetcher.reset.mockClear();
      const back = [...container.querySelectorAll('button')].find(
        (el) => el.textContent === 'Back',
      );
      act(() => back?.click());
      expect(fetcher.reset).toHaveBeenCalledOnce();
    } finally {
      fetcher.data = undefined;
    }
    mount({ prefix: '10.55120' });
    expect(container.textContent).not.toContain('Crossref already has a journal');
    expect(container.querySelector('input[name="title"]')).not.toBeNull();
  });
});
