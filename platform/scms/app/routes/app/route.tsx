import type { Route } from './+types/route';
import { redirect, Outlet } from 'react-router';
import { withAppContext, resolveAccessibleDefaultRoute } from '@curvenote/scms-server';
import { SideNavGroup } from '@curvenote/app-shell';
import {
  GlobalErrorBoundary,
  LoadingBar,
  MainWrapper,
  PageFrame,
  PrimaryNav,
  getBrandingFromMetaMatches,
  shouldRevalidatePageView,
} from '@curvenote/scms-core';
import { extensions as clientExtensions } from '../../extensions/client';

/** Moving between a page's views (`?tab=`) doesn't run this loader again. */
export const shouldRevalidate = shouldRevalidatePageView;

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppContext(args);
  const pathname = new URL(args.request.url).pathname;
  if (pathname === '/app') {
    // Pick the first navigation item the user can access, preferring the
    // configured defaultRoute. This also catches the case where a gated child
    // route (e.g. /app/dashboard) bounced the user back to /app because they
    // lack the required scopes - without this we would redirect-loop.
    const navConfig = ctx.$config.app?.navigation;
    const target = resolveAccessibleDefaultRoute(ctx, navConfig);
    if (target) throw redirect('/app/' + target);
    return { scopes: ctx.scopes, noAccessibleRoute: true };
  }

  return { scopes: ctx.scopes, noAccessibleRoute: false };
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ key: 'title', title: branding.title }];
};

export default function App({ loaderData }: Route.ComponentProps) {
  // The main menu, then (from the route inside) a second menu and the page, side by side.
  // The menus stick to the top while the window scrolls the page, and float over it together
  // on a narrow screen: on a phone, opening one closes the other.
  return (
    <SideNavGroup linkBelow="md">
      <div data-name="app-route" className="flex relative w-full min-h-svh">
        <div className="fixed top-0 z-50 w-full">
          <LoadingBar />
        </div>
        <PrimaryNav extensions={clientExtensions} />
        <div data-name="app-layout" className="flex flex-1 min-w-0">
          {loaderData?.noAccessibleRoute ? <NoAccessibleRoute /> : <Outlet />}
        </div>
      </div>
    </SideNavGroup>
  );
}

function NoAccessibleRoute() {
  return (
    <MainWrapper>
      <PageFrame hasSecondaryNav={false}>
        <div className="py-16 mx-auto max-w-xl text-center">
          <h1 className="mb-4 text-3xl font-light text-blue-900 dark:text-gray-100">
            No sections available
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Your account doesn't have permission to view any sections of this app yet. If you
            believe this is a mistake, please contact your administrator.
          </p>
        </div>
      </PageFrame>
    </MainWrapper>
  );
}

export function ErrorBoundary() {
  return <GlobalErrorBoundary />;
}
