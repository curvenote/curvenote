// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { SidebarMenu, SidebarProvider } from '@curvenote/design/sidebar';
import { TooltipProvider } from '@curvenote/design/tooltip';
import { NavMenuItem, type NavItem } from './NavItems.js';

const Icon = () => <svg />;

const item: NavItem = {
  id: 'submissions',
  label: 'Submissions',
  icon: Icon,
  to: '/app/works/w1/submissions',
  children: [{ id: 'cs', label: 'Curve Space', icon: Icon, to: '/app/works/w1/site/cs' }],
};

function render(defaultOpen: boolean) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/app/works/w1/submissions']}>
      <TooltipProvider>
        <SidebarProvider defaultOpen={defaultOpen}>
          <SidebarMenu>
            <NavMenuItem item={item} />
          </SidebarMenu>
        </SidebarProvider>
      </TooltipProvider>
    </MemoryRouter>,
  );
}

describe('NavMenuItem', () => {
  it('nests its children under it in an open menu', () => {
    const html = render(true);
    expect(html).toContain('data-sidebar="menu-sub"');
  });

  it('shows its children as rows of their own in a collapsed menu', () => {
    const html = render(false);
    expect(html).not.toContain('data-sidebar="menu-sub"');
    expect(html).toMatch(/data-sidebar="menu-button"[^>]*href="\/app\/works\/w1\/site\/cs"/);
  });
});
