// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { DoubleSidebar } from '@curvenote/design/double-sidebar';
import { TooltipProvider } from '@curvenote/design/tooltip';
import {
  PageViewsNav,
  REPLACES_SECTION_MENU,
  pageViewFrom,
  pageViewUrl,
  pageViewsMenu,
  replacesSectionMenu,
  shouldRevalidatePageView,
  type PageView,
} from './PageViews.js';

const VIEWS: PageView[] = [
  { id: 'first', label: 'First' },
  { id: 'second', label: 'Second' },
];

describe('pageViewFrom', () => {
  it('reads the view from ?tab=', () => {
    expect(pageViewFrom(VIEWS, '?tab=second')).toBe('second');
  });

  it('falls back to the first view without a tab, or with one it does not know', () => {
    expect(pageViewFrom(VIEWS, '')).toBe('first');
    expect(pageViewFrom(VIEWS, '?tab=nope')).toBe('first');
  });

  it('is empty when there are no views', () => {
    expect(pageViewFrom([], '?tab=second')).toBe('');
  });
});

describe('pageViewUrl', () => {
  it("is the page's own address for the first view, ?tab= for the others", () => {
    expect(pageViewUrl('/app/system/roles', VIEWS, 'first')).toBe('/app/system/roles');
    expect(pageViewUrl('/app/system/roles', VIEWS, 'second')).toBe('/app/system/roles?tab=second');
  });

  it('encodes the id', () => {
    const views = [...VIEWS, { id: 'a b&c', label: 'Odd' }];
    expect(pageViewUrl('/x', views, 'a b&c')).toBe('/x?tab=a+b%26c');
  });
});

describe('pageViewsMenu', () => {
  it('marks only the current view active', () => {
    const [{ menus }] = pageViewsMenu('/x', VIEWS, 'second');
    expect(menus.map(({ name, active }) => [name, active])).toEqual([
      ['first', false],
      ['second', true],
    ]);
  });
});

describe('replacesSectionMenu', () => {
  it('finds the handle on any match', () => {
    expect(replacesSectionMenu([{ handle: undefined }, { handle: REPLACES_SECTION_MENU }])).toBe(
      true,
    );
  });

  it('ignores other handles', () => {
    expect(replacesSectionMenu([{}, { handle: { breadcrumb: 'x' } }, { handle: null }])).toBe(
      false,
    );
  });
});

describe('shouldRevalidatePageView', () => {
  function check(from: string, to: string, extra: { formMethod?: string } = {}) {
    return shouldRevalidatePageView({
      currentUrl: new URL(from, 'http://x'),
      nextUrl: new URL(to, 'http://x'),
      defaultShouldRevalidate: true,
      ...extra,
    } as Parameters<typeof shouldRevalidatePageView>[0]);
  }

  it('skips the loaders when only the view changes', () => {
    expect(check('/app/system/roles', '/app/system/roles?tab=system-roles')).toBe(false);
    expect(check('/app/system/jobs?tab=queues', '/app/system/jobs')).toBe(false);
  });

  it('runs them after a form submission, even on the same view', () => {
    expect(
      check('/app/system/roles', '/app/system/roles?tab=system-roles', { formMethod: 'POST' }),
    ).toBe(true);
  });

  it('runs them for another page or another query', () => {
    expect(check('/app/system/roles', '/app/system/jobs?tab=queues')).toBe(true);
    expect(check('/app/system/jobs', '/app/system/jobs?tab=queues&page=2')).toBe(true);
  });

  it('runs them when the address is the same (a refresh)', () => {
    expect(check('/app/system/cron?tab=config', '/app/system/cron?tab=config')).toBe(true);
  });
});

describe('PageViewsNav', () => {
  function render(entry: string) {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[entry]}>
        <TooltipProvider>
          <DoubleSidebar>
            <PageViewsNav
              title="Roles"
              baseUrl="/app/system/roles"
              back={{ label: 'System Settings', url: '/app/system' }}
              views={VIEWS}
              current={pageViewFrom(VIEWS, new URL(entry, 'http://x').search)}
            />
          </DoubleSidebar>
        </TooltipProvider>
      </MemoryRouter>,
    );
  }

  it('draws a row back to the section and a link per view', () => {
    const html = render('/app/system/roles');
    expect(html).toContain('href="/app/system"');
    expect(html).toContain('System Settings');
    expect(html).toMatch(/<nav[^>]*aria-label="Roles"/);
    expect(html).toContain('href="/app/system/roles?tab=second"');
  });

  it('marks the first view current on the page itself', () => {
    const html = render('/app/system/roles');
    expect(html).toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*First/);
    expect(html).not.toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*Second/);
  });

  it('marks the view in ?tab= current, and not the first', () => {
    const html = render('/app/system/roles?tab=second');
    expect(html).toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*Second/);
    expect(html).not.toMatch(/aria-current="page"[^>]*>(?:(?!<\/a>).)*First/);
  });
});
