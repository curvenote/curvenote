// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const fetcher = vi.hoisted(() => ({
  state: 'idle',
  data: undefined as unknown,
  submit: () => {},
  Form: (props: Record<string, unknown>) => <form {...props} />,
}));
vi.mock('react-router', () => ({ useFetcher: () => fetcher }));

import { SitesRouterPanel } from './SitesRouterPanel.js';

const site = { id: 's1', name: 'smith', title: 'Smith Lab', private: false };

function render(routes: unknown[]) {
  fetcher.data = { success: true, routes };
  return renderToStaticMarkup(<SitesRouterPanel />);
}

describe('SitesRouterPanel', () => {
  it('shows a route attached to a site, with its link and default domain', () => {
    const html = render([
      {
        slug: 'smith',
        domain: 'smith.example.org',
        check: { attached: true, isDefault: true, site },
      },
    ]);
    expect(html).toContain('smith.example.org');
    expect(html).toContain('href="/sites/smith"');
    expect(html).toContain('href="/app/sites/smith"');
    expect(html).toContain('Smith Lab');
    expect(html).toContain('default domain');
    expect(html).not.toContain('Not configured');
  });

  it('marks a route whose domain is on no site as not configured', () => {
    const html = render([{ slug: 'x', domain: 'xy.example.org', check: { attached: false } }]);
    expect(html).toContain('Not configured');
    expect(html).toContain('No site on this workspace has this domain yet');
  });

  it('warns that visitors sign in when the site is private', () => {
    const html = render([
      {
        slug: 'smith',
        domain: 'smith.example.org',
        check: { attached: true, isDefault: false, site: { ...site, private: true } },
      },
    ]);
    expect(html).toContain('Visitors will be asked to sign in');
    expect(html).not.toContain('default domain');
  });

  it('disables the row actions once its route is deleted, until the list reloads', () => {
    fetcher.data = {
      success: true,
      deleted: 'x',
      routes: [{ slug: 'x', domain: 'xy.example.org', check: { attached: false } }],
    };
    const html = renderToStaticMarkup(<SitesRouterPanel />);
    expect(html).toMatch(/aria-label="Delete \/sites\/x" disabled=""/);
    expect(html).toMatch(/aria-label="Edit \/sites\/x" disabled=""/);
  });

  it('offers a form to add a route', () => {
    const html = render([]);
    expect(html).toContain('No routes yet.');
    expect(html).toContain('value="sites-router-create"');
    expect(html).toContain('Add route');
  });
});
