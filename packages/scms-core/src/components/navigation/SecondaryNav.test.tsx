// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { DoubleSidebar } from '@curvenote/design/double-sidebar';
import { TooltipProvider } from '@curvenote/design/tooltip';
import { SecondaryNav } from './SecondaryNav.js';
import type { MenuSubItem } from './types.js';

function renderSubmissions(subMenus: MenuSubItem[]) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/app/works/w_4f2a/details']}>
      <TooltipProvider>
        <DoubleSidebar>
          <SecondaryNav
            title="Work"
            contents={[
              {
                menus: [
                  {
                    name: 'work.submissions',
                    label: 'Submissions',
                    url: subMenus[0].url,
                    subMenus,
                  },
                ],
              },
            ]}
          />
        </DoubleSidebar>
      </TooltipProvider>
    </MemoryRouter>,
  );
}

describe('SecondaryNav', () => {
  it("shows a sub-item's badge after its label", () => {
    const html = renderSubmissions([
      {
        label: 'Test Site',
        url: '/app/works/w_4f2a/site/test-site/submission/sv_draft',
        siteName: 'test-site',
        badge: 'Draft',
      },
    ]);

    expect(html).toMatch(/Test Site<\/span>(?:(?!<\/a>).)*>Draft<\/span>/);
  });

  it('shows no badge on a sub-item without one', () => {
    const html = renderSubmissions([
      {
        label: 'Test Site',
        url: '/app/works/w_4f2a/site/test-site/submission/sv_submitted',
        siteName: 'test-site',
      },
    ]);

    expect(html).not.toContain('Draft');
  });

  it('shows an empty badge as no badge', () => {
    const item = {
      label: 'Test Site',
      url: '/app/works/w_4f2a/site/test-site/submission/sv_submitted',
      siteName: 'test-site',
    };

    expect(renderSubmissions([{ ...item, badge: '' }])).toBe(renderSubmissions([item]));
  });
});
