// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ListingFilteredEmpty } from './ListingFilteredEmpty.js';

const FILTERS = { keys: ['q', 'siteIds'] };

function renderAt(url: string) {
  return renderToStaticMarkup(
    <RouterProvider
      router={createMemoryRouter(
        [{ path: '*', element: <ListingFilteredEmpty noun="submissions" filters={FILTERS} /> }],
        { initialEntries: [url] },
      )}
    />,
  );
}

describe('ListingFilteredEmpty', () => {
  it('names the search term nothing matched', () => {
    const html = renderAt('/?q=phase+imaging');
    expect(html).toContain('No submissions match “phase imaging”.');
    expect(html).toContain('Try a different search or remove some filters.');
    expect(html).toContain('Clear filters');
  });

  it('falls back to the current filters without a search term', () => {
    expect(renderAt('/?siteIds=test-site')).toContain('No submissions match the current filters.');
  });
});
