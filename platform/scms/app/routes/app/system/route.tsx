import type { Route } from './+types/route';
import { Outlet, redirect, useMatches } from 'react-router';
import {
  MainWrapper,
  SecondaryNav,
  replacesSectionMenu,
  shouldRevalidatePageView,
} from '@curvenote/scms-core';
import { userHasScope, withAppAdminContext } from '@curvenote/scms-server';
import { buildMenu, visibleMenu } from './menu';
import { extensions } from '../../../extensions/client';

/** Moving between a page's views (`?tab=`) doesn't rebuild the menu. */
export const shouldRevalidate = shouldRevalidatePageView;

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppAdminContext(args, { redirectTo: '/app' });
  const pathname = new URL(ctx.request.url).pathname;
  if (pathname === '/app/system') {
    return redirect('/app/system/users');
  }
  // Each item asks for its screen's scope: all visible under the bypass
  const menu = visibleMenu(buildMenu('/app/system'), (scope) => userHasScope(ctx.user, scope));
  return { menu };
}

export default function Guard({ loaderData }: Route.ComponentProps) {
  const { menu } = loaderData;
  // A page with views of its own (Roles, Jobs, …) draws its menu in this one's place
  if (replacesSectionMenu(useMatches())) return <Outlet />;

  return (
    <>
      <SecondaryNav
        contents={menu}
        icon="admin.services"
        title="System Settings"
        subtitle="Systems administrators only"
        extensions={extensions}
      />
      <MainWrapper hasSecondaryNav>
        <Outlet />
      </MainWrapper>
    </>
  );
}
