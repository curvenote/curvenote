import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { useEffect, useState } from 'react';
import {
  clientHasScope,
  useMyUser,
  error401,
  error404,
  PageFrame,
  useRevalidateOnInterval,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
} from '@curvenote/scms-core';
import { withAppSiteContext } from '@curvenote/scms-server';
import { loadSubmissionDetailPage } from '../$siteName.submissions.$submissionId/loader.server.js';
import type { SubmissionDetailPageData } from '../$siteName.submissions.$submissionId/loader.server.js';
import { SubmissionVersionTimeline } from '../$siteName.submissions.$submissionId/SubmissionVersionTimeline.js';
import { useSitesCrumb } from '../../sitesCrumb.js';

export const loader = async (args: LoaderFunctionArgs): Promise<SubmissionDetailPageData> => {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.read], {
    redirectTo: '/app',
    redirect: true,
  });
  const { siteName, submissionId } = args.params;
  if (!siteName || !submissionId) throw error404();
  if (!ctx.user) throw error401();
  const page = await loadSubmissionDetailPage(ctx, siteName, submissionId);
  if (page == null) throw error404();
  return page;
};

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [
    {
      title: joinPageTitle(
        loaderData?.activeVersion.site_work.title,
        'Versions',
        loaderData?.site.title,
        branding.title,
      ),
    },
  ];
};

/**
 * Every version of the submission with what happened to each: the same listing as at the
 * foot of the overview, on a page of its own.
 */
export default function SubmissionVersionsRoute({
  loaderData,
}: {
  loaderData: SubmissionDetailPageData;
}) {
  const sitesCrumb = useSitesCrumb();
  const {
    userScopes,
    submission,
    submissionVersions,
    site,
    signature,
    workflow,
    poll,
    activeVersion,
    checkServiceRunsByWorkVersionId,
    unpublishLocked,
    liveDoi,
  } = loaderData;

  const [enabled, setEnabled] = useState(poll);
  useRevalidateOnInterval({ enabled, interval: 1000 });
  useEffect(() => {
    setEnabled(poll);
  }, [poll]);

  const myUser = useMyUser();
  const canUpdateStatus = clientHasScope(
    { scopes: userScopes, admin_bypass: myUser?.admin_bypass, site_mode: myUser?.site_mode },
    scopes.site.submissions.update,
    { siteName: site.name },
  );
  const base = `/app/sites/${site.name}/submissions/${submission.id}`;
  const breadcrumbs = [
    sitesCrumb,
    { label: site.title || site.name, href: `/app/sites/${site.name}` },
    { label: 'Submissions', href: `/app/sites/${site.name}/submissions` },
    { label: activeVersion.site_work.title || submission.id, href: base },
    { label: 'Versions', isCurrentPage: true },
  ];

  return (
    <PageFrame
      breadcrumbs={breadcrumbs}
      title="Versions"
      subtitle="Every version of this submission, and what happened to each."
    >
      <div className="mt-4">
        <SubmissionVersionTimeline
          workflow={workflow}
          submissionVersions={submissionVersions}
          activities={submission.activity}
          checkServiceRunsByWorkVersionId={checkServiceRunsByWorkVersionId}
          canUpdateStatus={canUpdateStatus}
          unpublishLocked={unpublishLocked}
          liveDoi={liveDoi}
          site={site}
          signature={signature}
        />
      </div>
    </PageFrame>
  );
}
