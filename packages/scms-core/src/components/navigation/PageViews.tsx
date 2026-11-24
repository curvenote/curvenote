import type { ReactNode } from 'react';
import { useSearchParams, type ShouldRevalidateFunctionArgs } from 'react-router';
import { MainWrapper } from '../layout/MainWrapper.js';
import { SecondaryNav } from './SecondaryNav.js';
import type { MenuContents } from './types.js';
import type { ClientExtension } from '../../modules/index.js';

/**
 * One view of a page that has several (a page's own third level, such as Roles' custom and
 * system roles), picked from its menu rather than from tabs on the page.
 */
export type PageView = {
  id: string;
  label: string;
  /** An icon by name (as menu items take), or its own node. An extension's id gives its icon. */
  icon?: ReactNode;
};

/** The query parameter that holds the view, as the Jobs and Cron pages always had it. */
export const PAGE_VIEW_PARAM = 'tab';

/**
 * Set on a route's `handle` when its page draws its own menu in the section's place (see
 * {@link PageViewsLayout}), so the section's layout (System, Platform) leaves its menu out.
 */
export const REPLACES_SECTION_MENU = { replacesSectionMenu: true } as const;

export function replacesSectionMenu(matches: { handle?: unknown }[]): boolean {
  return matches.some(
    ({ handle }) =>
      typeof handle === 'object' &&
      handle !== null &&
      (handle as { replacesSectionMenu?: unknown }).replacesSectionMenu === true,
  );
}

/**
 * The view in the address: `?tab=<id>` when that is one of `views`, else the first. The first
 * view has no `tab`, so the page's own address still opens it.
 */
export function pageViewFrom(views: PageView[], search: URLSearchParams | string): string {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const wanted = params.get(PAGE_VIEW_PARAM);
  return views.find(({ id }) => id === wanted)?.id ?? views[0]?.id ?? '';
}

export function usePageView(views: PageView[]): string {
  const [searchParams] = useSearchParams();
  return pageViewFrom(views, searchParams);
}

/**
 * A route's `shouldRevalidate` for a page with views: going from one view to another changes
 * only `?tab=`, and the loader already loaded every view's data, so it doesn't run again. Any
 * other change (a form submission, another page or query, a refresh of the same address) runs
 * it as usual. Export it from the page's route and from its section's layout; the app's root
 * and `app` layouts export it too, so a view change sends no request at all.
 */
export function shouldRevalidatePageView({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  if (formMethod && formMethod.toUpperCase() !== 'GET') return defaultShouldRevalidate;
  if (currentUrl.pathname !== nextUrl.pathname) return defaultShouldRevalidate;
  const current = new URLSearchParams(currentUrl.search);
  const next = new URLSearchParams(nextUrl.search);
  if (current.get(PAGE_VIEW_PARAM) === next.get(PAGE_VIEW_PARAM)) return defaultShouldRevalidate;
  current.delete(PAGE_VIEW_PARAM);
  next.delete(PAGE_VIEW_PARAM);
  current.sort();
  next.sort();
  if (current.toString() !== next.toString()) return defaultShouldRevalidate;
  return false;
}

/** Where a view is: the page itself for the first, `?tab=<id>` for the others. */
export function pageViewUrl(baseUrl: string, views: PageView[], id: string): string {
  return id === views[0]?.id
    ? baseUrl
    : `${baseUrl}?${new URLSearchParams({ [PAGE_VIEW_PARAM]: id })}`;
}

/** The menu of a page's views, the current one active. */
export function pageViewsMenu(baseUrl: string, views: PageView[], current: string): MenuContents {
  return [
    {
      menus: views.map(({ id, label, icon }) => ({
        name: id,
        label,
        icon,
        url: pageViewUrl(baseUrl, views, id),
        // The address alone can't tell: the first view has no `tab`.
        active: id === current,
      })),
    },
  ];
}

type PageViewsNavProps = {
  title: string;
  icon?: ReactNode;
  /** The page's own address, such as `/app/system/roles`. */
  baseUrl: string;
  /** The section the page is in, such as System Settings. */
  back: { label: string; url: string };
  views: PageView[];
  /** From {@link usePageView}. */
  current: string;
  extensions?: ClientExtension[];
};

/** The page's own menu: a row back to its section, its title, then a view per item. */
export function PageViewsNav({
  title,
  icon,
  baseUrl,
  back,
  views,
  current,
  extensions,
}: PageViewsNavProps) {
  return (
    <SecondaryNav
      contents={pageViewsMenu(baseUrl, views, current)}
      title={title}
      icon={icon}
      back={back}
      extensions={extensions}
    />
  );
}

/**
 * A page with several views, under a menu of its own that takes its section's place: a row
 * back to the section, the page's title, then a view per item (as a submission's menu goes
 * back to All Submissions). The views stay on the page's own route, picked by `?tab=`.
 *
 * The route sets `handle = REPLACES_SECTION_MENU` and wraps its `PageFrame` in this.
 */
export function PageViewsLayout({ children, ...nav }: PageViewsNavProps & { children: ReactNode }) {
  return (
    <>
      <PageViewsNav {...nav} />
      <MainWrapper hasSecondaryNav>{children}</MainWrapper>
    </>
  );
}
