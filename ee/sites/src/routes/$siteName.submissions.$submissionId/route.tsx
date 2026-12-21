import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import { data } from 'react-router';
import {
  clientHasScope,
  useMyUser,
  error401,
  error404,
  PageFrame,
  useRevalidateOnInterval,
  useDeploymentConfig,
  getBrandingFromMetaMatches,
  joinPageTitle,
  TrackEvent,
  scopes,
  getExtensionCheckServicesFromClientConfig,
  useClientExtensions,
  withoutHiddenCheckServices,
} from '@curvenote/scms-core';
import {
  withAppSiteContext,
  userHasSiteScope,
  userHasScope,
  assertUserDefined,
} from '@curvenote/scms-server';
import { formatPublicationDate } from '../../publicationDateCalendar.js';
import { loadSubmissionDetailPage } from './loader.server.js';
import type { SubmissionDetailPageData } from './loader.server.js';
import {
  actionAddSlug,
  actionDeleteSlug,
  actionSetCollection,
  actionSetKind,
  actionSetPrimarySlug,
  actionUpdateDatePublished,
  formIdsMatchUrl,
  submissionNotFound,
} from './actionHelpers.server.js';
import { dbSubmissionIsOnSite } from './db.server.js';
import { actionAssignTag, actionRemoveTag } from './tags.server.js';
import { actionRegisterDoi } from './doi.server.js';
import {
  registerDoiDialogDetails,
  revalidatesAfterFailure,
  SUBMISSION_DETAIL_FORM_ACTIONS,
} from './SubmissionDetails.utils.js';
import {
  actionCreateMagicLink,
  actionRevokeMagicLink,
  actionReactivateMagicLink,
  actionDeleteMagicLink,
} from './magicLinks.server.js';
import { useEffect, useMemo, useState } from 'react';
import { SubmissionDetails } from './SubmissionDetails.js';
import { MagicLinks } from './MagicLinks.js';
import { SubmissionSummaryCard } from './SubmissionSummaryCard.js';
import { HeaderRegisterDoi } from './HeaderRegisterDoi.js';
import { RegisterDoiToast } from './RegisterDoiFetcher.js';
import { SubmissionVersionTimeline } from './SubmissionVersionTimeline.js';
import { useSitesCrumb } from '../../sitesCrumb.js';

export const loader = async (args: LoaderFunctionArgs): Promise<SubmissionDetailPageData> => {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.read], {
    redirectTo: '/app',
    redirect: true,
  });

  const { siteName, submissionId } = args.params;
  if (!siteName) throw new Error('Missing siteName');
  if (!submissionId) throw new Error('Missing submissionId');
  if (!ctx.user) throw error401();
  // The server asks userHasSiteScope, as withAppSiteContext does
  if (!userHasSiteScope(ctx.user, scopes.site.submissions.read, ctx.site.id)) {
    throw error401();
  }

  const page = await loadSubmissionDetailPage(ctx, siteName, submissionId);
  if (page == null) throw error404();

  const { submission, submissionVersions, activeVersion } = page;

  await ctx.trackEvent(TrackEvent.SUBMISSION_VIEWED, {
    submissionId: submission.id,
    siteName: ctx.site.name,
    submissionStatus: activeVersion.status,
    workId: activeVersion.site_work.id,
    versionCount: submissionVersions.length,
    submissionKind: submission.kind.name,
    collectionName: submission.collection.name,
    workflowName: submission.collection.workflow,
  });

  await ctx.analytics.flush();

  return page;
};

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [scopes.site.submissions.update]);

  assertUserDefined(ctx.user);

  if (!userHasScope(ctx.user, scopes.site.submissions.update, ctx.site.name)) {
    return data(
      { message: 'unauthorized', error: 'current user cannot change slug' },
      { status: 401 },
    );
  }
  const { submissionId } = args.params;
  if (!submissionId) {
    return data({ error: 'Missing submissionId' }, { status: 400 });
  }
  const formData = await args.request.formData();
  const formAction = formData.get('formAction') as string | null;
  if (typeof formAction !== 'string' || formAction.length === 0) {
    return data({ error: 'Form action not set' }, { status: 400 });
  }

  // Every intent acts on the submission in the URL, which must be on the site in the URL; a form
  // id that names another submission or site is not found too.
  // The helpers take these ids from the URL, not the form.
  const onSite = await dbSubmissionIsOnSite(ctx.site.id, submissionId);
  if (!onSite || !formIdsMatchUrl(ctx, submissionId, formData)) return submissionNotFound();

  if (formAction === 'slug-remove') {
    return actionDeleteSlug(ctx, args, formData);
  } else if (formAction === 'slug-add') {
    return actionAddSlug(ctx, args, formData);
  } else if (formAction === 'slug-set-primary') {
    return actionSetPrimarySlug(ctx, args, formData);
  } else if (formAction === 'set-kind') {
    return actionSetKind(ctx, submissionId, formData);
  } else if (formAction === 'set-collection') {
    return actionSetCollection(ctx, args, formData);
  } else if (formAction === 'set-date-published') {
    return actionUpdateDatePublished(ctx, args, formData, ctx.user.id);
  } else if (formAction === 'tag-assign') {
    return actionAssignTag(ctx, formData);
  } else if (formAction === 'tag-remove') {
    return actionRemoveTag(ctx, formData);
  } else if (formAction === 'magic-link-create') {
    return actionCreateMagicLink(ctx, args, formData);
  } else if (formAction === 'magic-link-revoke') {
    return actionRevokeMagicLink(ctx, args, formData);
  } else if (formAction === 'magic-link-reactivate') {
    return actionReactivateMagicLink(ctx, args, formData);
  } else if (formAction === 'magic-link-delete') {
    return actionDeleteMagicLink(ctx, args, formData);
  } else if (formAction === SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi) {
    return actionRegisterDoi(ctx, submissionId, formData);
  }

  return null;
}

/**
 * A failed tag change or Register DOI still reloads the page data. By default React Router skips
 * revalidation after a 4xx/5xx action, which leaves the page on stale data: a tag deleted from the
 * catalog in another tab stays on screen, and a refused Register DOI that turned DOIs on for the
 * kind keeps offering the old type. Every retry then fails the same way.
 */
export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (revalidatesAfterFailure(formData?.get('formAction'))) {
    return true;
  }
  return defaultShouldRevalidate;
}

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [
    {
      title: joinPageTitle(
        loaderData?.activeVersion.site_work.title,
        'Submission Details',
        loaderData?.site.title,
        branding.title,
      ),
    },
  ];
};

export default function SubmissionDetailRoute({
  loaderData,
}: {
  loaderData: SubmissionDetailPageData;
}) {
  const sitesCrumb = useSitesCrumb();
  const config = useDeploymentConfig();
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
    hiddenCheckServiceIds,
    unpublishLocked,
    liveDoi,
    canRegisterDoi,
    doiRow,
  } = loaderData;

  // Each run shows its service's own row; without these every run falls back to a generic one
  const clientExtensions = useClientExtensions();
  const checkServices = useMemo(
    () =>
      withoutHiddenCheckServices(
        getExtensionCheckServicesFromClientConfig(config, clientExtensions),
        hiddenCheckServiceIds,
      ),
    [config, clientExtensions, hiddenCheckServiceIds],
  );

  const { date_published } = submission;
  const { title, description, authors, doi } = activeVersion.site_work;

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

  const breadcrumbs = [
    sitesCrumb,
    { label: site.title || site.name, href: `/app/sites/${site.name}` },
    { label: 'Submissions', href: `/app/sites/${site.name}/submissions` },
    { label: title || submission.id, isCurrentPage: true },
  ];

  const baseUrl = config.renderServiceUrl ?? site.links.html;

  const publishedOn = date_published
    ? `Published on ${formatPublicationDate(date_published)}`
    : undefined;

  return (
    <PageFrame breadcrumbs={breadcrumbs}>
      <div className="mt-4 space-y-6 md:space-y-10">
        <RegisterDoiToast />
        <SubmissionSummaryCard
          title={title}
          description={description}
          authors={authors}
          publishedOn={publishedOn}
          doi={doi}
          actions={
            <HeaderRegisterDoi
              doiRow={doiRow}
              canRegister={canRegisterDoi}
              details={registerDoiDialogDetails({
                ...loaderData,
                baseUrl,
                adminBypass: myUser?.admin_bypass,
                siteMode: myUser?.site_mode,
              })}
            />
          }
        />
        <SubmissionDetails baseUrl={baseUrl} />
        <MagicLinks />
        <SubmissionVersionTimeline
          workflow={workflow}
          submissionVersions={submissionVersions}
          activities={submission.activity}
          checkServiceRunsByWorkVersionId={checkServiceRunsByWorkVersionId}
          checkServices={checkServices}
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
