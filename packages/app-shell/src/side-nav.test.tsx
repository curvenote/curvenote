// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { Circle } from 'lucide-react';
import { isActive, SideNav, type SideNavItem } from './side-nav.js';

const here = { pathname: '/draft', search: '?step=2', hash: '', state: null, key: 'default' };

function renderMenu(items: SideNavItem[]) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/draft?step=2']}>
      <SideNav title="Submission" icon={Circle} sections={[{ id: 'steps', items }]} />
    </MemoryRouter>,
  );
}

describe('SideNav', () => {
  it('draws a disabled item without a link', () => {
    const html = renderMenu([
      { id: 'later', label: 'Summary', icon: Circle, to: '/draft?step=6', disabled: true },
    ]);
    expect(html).toMatch(/<span[^>]*aria-disabled="true"[^>]*>(?:(?!<\/?a[ >]).)*Summary/);
    expect(html).not.toContain('href="/draft?step=6"');
  });

  it('never marks a disabled item as the current page', () => {
    const item = { id: 'here', label: 'Files', icon: Circle, to: '/draft?step=2', disabled: true };
    expect(isActive(item, here)).toBe(false);
  });
});
