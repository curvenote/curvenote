// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ListingSortMenu, listingSortValue } from './ListingSortMenu.js';

const OPTIONS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
];

function renderAt(url: string) {
  return renderToStaticMarkup(
    <RouterProvider
      router={createMemoryRouter(
        [{ path: '*', element: <ListingSortMenu options={OPTIONS} defaultValue="newest" /> }],
        { initialEntries: [url] },
      )}
    />,
  );
}

describe('listingSortValue', () => {
  it('reads a known sort from the URL', () => {
    expect(listingSortValue(new URLSearchParams('sort=oldest'), OPTIONS, 'newest')).toBe('oldest');
  });

  it('falls back to the default when the param is missing or unknown', () => {
    expect(listingSortValue(new URLSearchParams(''), OPTIONS, 'newest')).toBe('newest');
    expect(listingSortValue(new URLSearchParams('sort=title'), OPTIONS, 'newest')).toBe('newest');
  });

  it('reads another param key', () => {
    expect(listingSortValue(new URLSearchParams('order=oldest'), OPTIONS, 'newest', 'order')).toBe(
      'oldest',
    );
  });
});

describe('ListingSortMenu', () => {
  it('labels the trigger with the default sort', () => {
    expect(renderAt('/')).toContain('aria-label="Sort by: Newest first"');
  });

  it('labels the trigger with the sort in the URL', () => {
    expect(renderAt('/?sort=oldest')).toContain('aria-label="Sort by: Oldest first"');
  });
});
