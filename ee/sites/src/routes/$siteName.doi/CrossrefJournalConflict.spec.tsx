// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const save = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as unknown,
  Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
}));

vi.mock('react-router', () => ({
  useFetcher: () => save,
  useLocation: () => ({ pathname: '/app/sites/coastal/doi', search: '', hash: '' }),
}));

import { CrossrefJournalConflict } from './CrossrefJournalConflict.js';

const coastal = {
  title: 'Coastal Ecology Letters',
  doi: '10.55120/coastal-ecol',
  issnElectronic: '2768-4512',
  issnPrint: null,
  takenByOtherSite: false,
};
const conflict = {
  notice:
    'Crossref already has a journal with ISSN 2768-4512. Articles with this ISSN can only be registered in it, so this is the journal to use.',
  matches: [coastal],
};

const render = (matches = conflict.matches) =>
  renderToStaticMarkup(
    <CrossrefJournalConflict
      conflict={{ ...conflict, matches }}
      abbrevTitle="Coast. Ecol. Lett."
      fetcher={save as never}
      onBack={() => {}}
    />,
  );

describe('CrossrefJournalConflict', () => {
  it('offers Crossref’s journal, picked, with no search and no way to set up a new one', () => {
    const html = render();
    expect(html).toContain('Crossref already has a journal with ISSN 2768-4512.');
    expect(html).not.toContain('id="doi-journal-search"');
    expect(html).not.toContain('isn&#x27;t on Crossref yet');
    expect(html).toMatch(/data-state="checked"[^>]*value="10.55120\/coastal-ecol"/);
    expect(html).toContain('name="doi" value="10.55120/coastal-ecol"');
    expect(html).toContain('>Back</button>');
  });

  it('starts with the abbreviation typed in the form', () => {
    expect(render()).toMatch(/id="doi-journal-search-abbrev"[^>]*value="Coast. Ecol. Lett."/);
  });

  it('says so when none of Crossref’s journals can be used here', () => {
    const html = render([{ ...coastal, takenByOtherSite: true }]);
    expect(html).toContain('None of these journals can be used by this Site.');
    expect(html).toContain('>Curvenote support</button>');
  });
});
