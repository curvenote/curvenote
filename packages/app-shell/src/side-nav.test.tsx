// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { Circle } from 'lucide-react';
import { isActive, SideNav, type SideNavItem } from './side-nav.js';

const here = { pathname: '/draft', search: '?step=2', hash: '', state: null, key: 'default' };

function renderMenu(items: SideNavItem[], at = '/draft?step=2') {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[at]}>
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

  it('gives a folder a caret that opens it, shut until you are inside it', () => {
    const folder: SideNavItem = {
      id: 'site',
      label: 'Your public site',
      icon: Circle,
      to: '/docs/site',
      caret: true,
      children: [{ id: 'theme', label: 'Theme', icon: Circle, to: '/docs/site/theme' }],
    };
    const outside = renderMenu([folder], '/docs/other');
    expect(outside).toContain('aria-label="Open Your public site"');
    expect(outside).toContain('aria-expanded="false"');
    expect(outside).toMatch(/grid-rows-\[0fr\][^>]*inert/);
    const inside = renderMenu([folder], '/docs/site/theme');
    expect(inside).toContain('aria-label="Fold Your public site"');
    expect(inside).toContain('grid-rows-[1fr]');
  });

  it('lights a folded section heading when the page you are on is inside it', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/docs/site/theme']}>
        <SideNav
          title="Docs"
          icon={Circle}
          sections={[
            {
              id: 'sites',
              label: 'Sites',
              defaultOpen: false,
              items: [{ id: 'theme', label: 'Theme', icon: Circle, to: '/docs/site/theme' }],
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(/grid-rows-\[0fr\][^>]*inert/);
    expect(html).toContain('shadow-[inset_3px_0_0_var(--side-nav-accent)]');
  });
});
