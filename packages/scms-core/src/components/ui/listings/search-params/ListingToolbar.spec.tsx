// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { ListingToolbar } from './ListingToolbar.js';

const FILTERS = { keys: ['q', 'statuses'] };

function renderAt(url: string, search?: React.ReactNode) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <ListingToolbar total={3} filters={FILTERS} search={search}>
        <button type="button">Status</button>
      </ListingToolbar>
    </MemoryRouter>,
  );
}

describe('ListingToolbar', () => {
  it('lays out the controls it is given', () => {
    expect(renderAt('/')).toContain('<button type="button">Status</button>');
  });

  it('puts the search on its own row above the controls', () => {
    const html = renderAt('/', <input type="search" />);
    expect(html.indexOf('<input type="search"/>')).toBeGreaterThan(-1);
    expect(html.indexOf('<input type="search"/>')).toBeLessThan(
      html.indexOf('<button type="button">Status</button>'),
    );
    expect(html).toContain('border-b');
  });

  it('leaves the search row out without a search', () => {
    expect(renderAt('/')).not.toContain('border-b');
  });

  it('shows the results summary while a filter is active', () => {
    expect(renderAt('/?statuses=ERROR')).toContain('3 results matching current filters');
  });

  it('leaves the summary out without an active filter', () => {
    expect(renderAt('/?sort=oldest')).not.toContain('Clear filters');
  });
});
