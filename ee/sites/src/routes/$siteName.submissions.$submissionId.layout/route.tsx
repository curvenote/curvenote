import { Outlet } from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';
import {
  SecondaryNav,
  MainWrapper,
  WorkHeader,
  error404,
  formatDate,
  scopes,
  type MenuContents,
} from '@curvenote/scms-core';
import {
  privateSubmissionAssetUrl,
  resolveWorkVersionCdnMedia,
  userHasSiteScope,
  withAppSiteContext,
} from '@curvenote/scms-server';
import { extension } from '../../client.js';
import { dbGetSubmissionMenuHeader } from './db.server.js';
import { buildSubmissionMenu, REPLACES_SITE_MENU } from './menu.js';
import { formatSiteLayoutSite } from '../$siteName/layout.format.server.js';

export const handle = REPLACES_SITE_MENU;

interface LoaderData {
  menu: MenuContents;
  baseUrl: string;
  sitesUrl: string;
  header: {
    title: string;
    authors: string[];
    thumbnail?: string;
    versions: number;
    site: { name: string; logo?: string; url?: string };
    details: { label: string; value: string }[];
  };
}

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.read], {
    redirectTo: '/app',
    redirect: true,
  });
  const { submissionId } = args.params;
  if (!submissionId) throw error404();

  const row = await dbGetSubmissionMenuHeader(ctx.site.id, submissionId);
  if (!row) throw error404();

  const latest = row.versions[0];
  const wv = latest?.work_version;
  // Only a thumbnail that exists: a signed URL for a work without one 404s, and the header
  // shows a broken image until the page hydrates and drops it.
  // The SEO thumbnail is a path under sub/<submissionId>/, read from the private copy.
  let thumbnail = row.thumbnail
    ? await privateSubmissionAssetUrl(ctx, row.id, row.thumbnail)
    : undefined;
  if (!thumbnail && wv) {
    thumbnail = (await resolveWorkVersionCdnMedia(ctx, ctx.site.name, wv)).mediaThumbnailUrl;
  }

  const baseUrl = `/app/sites/${ctx.site.name}/submissions/${row.id}`;
  // The server asks userHasSiteScope, as withAppSiteContext does
  const canEdit = userHasSiteScope(ctx.user, scopes.site.submissions.update, ctx.site.id);

  return {
    menu: buildSubmissionMenu(baseUrl, { canEdit }),
    baseUrl,
    sitesUrl: `/app/sites/${ctx.site.name}/submissions`,
    header: {
      title: wv?.title || 'Untitled submission',
      authors: wv?.authors ?? [],
      thumbnail,
      versions: row._count.versions,
      site: {
        name: ctx.siteDTO.title || ctx.site.name,
        // A square mark on the thumbnail: the favicon fits it, a wide logo is cropped.
        logo: formatSiteLayoutSite(ctx).favicon || ctx.siteDTO.logo,
        url: ctx.siteDTO.links?.html,
      },
      details: [
        ...(latest
          ? [{ label: 'Status', value: latest.status.replace(/_/g, ' ').toLowerCase() }]
          : []),
        { label: 'Kind', value: row.kind.name },
        { label: 'Collection', value: row.collection.name },
        ...(latest ? [{ label: 'Updated', value: formatDate(latest.date_created) }] : []),
      ],
    },
  };
}

/**
 * A submission's pages, under a menu of their own that takes the site's place: its overview,
 * its versions and its SEO, with a way back to all submissions above them.
 */
export default function SubmissionLayout({ loaderData }: { loaderData: LoaderData }) {
  const { menu, baseUrl, sitesUrl, header } = loaderData;
  return (
    <>
      <SecondaryNav
        contents={menu}
        title="Submission"
        icon="work.details"
        to={baseUrl}
        back={{ label: 'All Submissions', url: sitesUrl }}
        extensions={[extension]}
        header={
          <WorkHeader
            title={header.title}
            authors={header.authors}
            thumbnail={header.thumbnail}
            to={baseUrl}
            site={{ ...header.site, details: header.details }}
          />
        }
      />
      <MainWrapper hasSecondaryNav>
        <Outlet />
      </MainWrapper>
    </>
  );
}
