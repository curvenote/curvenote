import type { Route } from './+types/route';
import { redirect, Outlet } from 'react-router';
import { withAppContext, resolveAccessibleDefaultRoute } from '@curvenote/scms-server';
import {
  AppFrame,
  ClientExtensionsProvider,
  GlobalErrorBoundary,
  LoadingBar,
  MainWrapper,
  PageFrame,
  getBrandingFromMetaMatches,
  menuStateFromCookies,
  shouldRevalidatePageView,
} from '@curvenote/scms-core';
import { extensions as clientExtensions } from '../../extensions/client';

/** Moving between a page's views (`?tab=`) doesn't run this loader again. */
export const shouldRevalidate = shouldRevalidatePageView;

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppContext(args);
  const pathname = new URL(args.request.url).pathname;
  const menuState = menuStateFromCookies(args.request.headers.get('Cookie'));
  if (pathname === '/app') {
    // Pick the first navigation item the user can access, preferring the
    // configured defaultRoute. This also catches the case where a gated child
    // route (e.g. /app/dashboard) bounced the user back to /app because they
    // lack the required scopes - without this we would redirect-loop.
    const navConfig = ctx.$config.app?.navigation;
    const target = resolveAccessibleDefaultRoute(ctx, navConfig);
    if (target) throw redirect('/app/' + target);
    return { scopes: ctx.scopes, noAccessibleRoute: true, menuState };
  }

  return { scopes: ctx.scopes, noAccessibleRoute: false, menuState };
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ key: 'title', title: branding.title }];
};

export default function App({ loaderData }: Route.ComponentProps) {
  return (
    <ClientExtensionsProvider extensions={clientExtensions}>
      <div className="fixed top-0 z-50 w-full">
        <LoadingBar />
      </div>
      <AppFrame extensions={clientExtensions} menuState={loaderData.menuState}>
        {loaderData?.noAccessibleRoute ? <NoAccessibleRoute /> : <Outlet />}
      </AppFrame>
    </ClientExtensionsProvider>
  );
}

function NoAccessibleRoute() {
  return (
    <MainWrapper>
      <PageFrame hasSecondaryNav={false}>
        <div className="py-16 mx-auto max-w-xl text-center">
          <h1 className="mb-4 text-3xl font-light text-foreground">No sections available</h1>
          <p className="text-muted-foreground">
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
