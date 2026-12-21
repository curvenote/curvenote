// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ListingToolbar } from './ListingToolbar.js';

const FILTERS = { keys: ['q', 'statuses'] };

function renderAt(url: string, search?: React.ReactNode) {
  return renderToStaticMarkup(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: '*',
            element: (
              <ListingToolbar total={3} filters={FILTERS} search={search}>
                <button type="button">Status</button>
              </ListingToolbar>
            ),
          },
        ],
        { initialEntries: [url] },
      )}
    />,
  );
}

describe('ListingToolbar', () => {
  it('lays out the controls it is given', () => {
    expect(renderAt('/')).toContain('<button type="button">Status</button>');
  });

  it('puts the search first, with the controls at its end', () => {
    const html = renderAt('/', <input type="search" />);
    expect(html.indexOf('<input type="search"/>')).toBeGreaterThan(-1);
    expect(html.indexOf('<input type="search"/>')).toBeLessThan(
      html.indexOf('<button type="button">Status</button>'),
    );
  });

  it('shows the results summary while a filter is active', () => {
    expect(renderAt('/?statuses=ERROR')).toContain('3 results matching current filters');
  });

  it('leaves the summary out without an active filter', () => {
    expect(renderAt('/?sort=oldest')).not.toContain('Clear filters');
  });
});
