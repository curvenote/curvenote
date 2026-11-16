import { redirect, Outlet, useMatches } from 'react-router';
import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import type { MenuContents } from '@curvenote/scms-core';
import {
  SecondaryNav,
  MainWrapper,
  site as siteScope,
  getBrandingFromMetaMatches,
  joinPageTitle,
} from '@curvenote/scms-core';
import { withAppSiteContext } from '@curvenote/scms-server';
import { buildMenu } from './menu.server.js';
import { formatSiteLayoutSite, type SiteLayoutSite } from './layout.format.server.js';
import { extension } from '../../client.js';
import { replacesSiteMenu } from '../$siteName.submissions.$submissionId.layout/menu.js';

interface LoaderData {
  scopes: string[];
  site: SiteLayoutSite;
  menu: MenuContents;
}

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData | Response> {
  const ctx = await withAppSiteContext(args, [siteScope.submissions.list], {
    redirectTo: '/app',
    redirect: true,
  });

  const pathname = new URL(args.request.url).pathname.replace(/\/$/, '');
  if (pathname === `/app/sites/${ctx.site.name}`) {
    return redirect(`/app/sites/${ctx.site.name}/submissions`);
  }

  const menu = await buildMenu(ctx);

  return { scopes: ctx.scopes, site: formatSiteLayoutSite(ctx), menu };
}

export const meta: MetaFunction = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle((loaderData as LoaderData).site.title, branding.title) }];
};

export default function ({ loaderData }: { loaderData: LoaderData }) {
  const { menu, site } = loaderData;
  // A page with a menu of its own (a submission's) draws it in the site menu's place.
  const nested = replacesSiteMenu(useMatches());
  if (nested) return <Outlet />;

  return (
    <>
      <SecondaryNav
        branding={{
          // The header's mark is a small square: the favicon fits it, a wide logo is cropped.
          logo: site.favicon || site.logo,
          logo_dark: site.logo_dark,
          url: site.links.html,
        }}
        title={site.title}
        contents={menu as MenuContents}
        extensions={[extension]}
      />
      <MainWrapper hasSecondaryNav>
        <Outlet />
      </MainWrapper>
    </>
  );
}
