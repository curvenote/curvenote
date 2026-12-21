// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ListingResultsSummary } from './ListingResultsSummary.js';

const FILTERS = { keys: ['q', 'siteIds'] };

function renderAt(url: string, total: number) {
  return renderToStaticMarkup(
    <RouterProvider
      router={createMemoryRouter(
        [{ path: '*', element: <ListingResultsSummary total={total} filters={FILTERS} /> }],
        { initialEntries: [url] },
      )}
    />,
  );
}

describe('ListingResultsSummary', () => {
  it('names the search term the results match', () => {
    const html = renderAt('/?q=photo', 1200);
    expect(html).toContain('1,200 results matching “photo”');
    expect(html).toContain('Clear filters');
  });

  it('falls back to the current filters without a search term', () => {
    expect(renderAt('/?siteIds=test-site', 1)).toContain('1 result matching current filters');
  });

  it('renders nothing when no filter is active', () => {
    expect(renderAt('/?sort=recent_created&page=2', 40)).toBe('');
  });
});
