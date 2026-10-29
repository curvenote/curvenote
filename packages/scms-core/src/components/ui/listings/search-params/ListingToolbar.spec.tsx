// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { ListingToolbar } from './ListingToolbar.js';

const FILTERS = { keys: ['q', 'statuses'] };

function renderAt(url: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <ListingToolbar total={3} filters={FILTERS}>
        <button type="button">Status</button>
      </ListingToolbar>
    </MemoryRouter>,
  );
}

describe('ListingToolbar', () => {
  it('lays out the controls it is given', () => {
    expect(renderAt('/')).toContain('<button type="button">Status</button>');
  });

  it('shows the results summary while a filter is active', () => {
    expect(renderAt('/?statuses=ERROR')).toContain('3 results matching current filters');
  });

  it('leaves the summary out without an active filter', () => {
    expect(renderAt('/?sort=oldest')).not.toContain('Clear filters');
  });
});
