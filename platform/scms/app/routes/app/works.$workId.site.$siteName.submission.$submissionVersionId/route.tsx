import type { Route } from './+types/route';
import { getPrimaryDomain, getPrismaClient, withSecureWorkContext } from '@curvenote/scms-server';
import {
  MainWrapper,
  PageFrame,
  work as workScopes,
  getBrandingFromMetaMatches,
  joinPageTitle,
  getWorkflow,
  registerExtensionWorkflows,
  resolveSiteWorkDoi,
  buildWorkVersionNumberByIdMap,
  scopes,
  useMenuCrumb,
} from '@curvenote/scms-core';
import type { ReactNode } from 'react';
import { redirect, useRouteLoaderData } from 'react-router';
import {
  getSubmissionActivities,
  getSubmissionForWorkAndSite,
  getSubmissionVersion,
  getSubmissionVersionsForWorkAndSite,
} from './db.server';
import { extensions } from '../../../extensions/client';
import type { loader as workLayoutLoader } from '../works.$workId/route';
import type { ReplacesWorkMenuHandle } from '../works.$workId/replacesWorkMenu';
import { WORK_ROUTE_CONTENT_CLASS } from '../works.$workId/workRouteLayout';
import { useClientCheckServices } from '../works.$workId/useClientCheckServices';
import { useWorkVersion } from '../works.$workId/useWorkVersion';
import { getStatusChanges, getStatusTrackerStops } from './statusTrackerStops';
import {
  getLaterSubmissionVersion,
  getSubmissionStatusMessage,
  getSubmissionStatusWarning,
} from './statusMessage';
import { StatusTracker } from './StatusTracker';
import { StatusWarning, type StatusWarningProps } from './StatusWarning';
import { getLatestStatusChange } from './submissionTimelineSections';
import { NewVersionButton } from './NewVersionButton';
import { SubmissionVersionMenu } from './SubmissionVersionMenu';
import { SubmittedWorkCard } from './SubmittedWorkCard';
import { SubmissionCategory } from './SubmissionCategory';
import { SubmissionChecksSummary } from './SubmissionChecksSummary';
import { SubmissionStatusCard } from './SubmissionStatusCard';
import { SubmissionTimeline } from './SubmissionTimeline';
import { draftAction, loadDraft } from './draft.server';
import { DraftStepsMenu } from './DraftStepsMenu';
import { DraftSubmission } from './DraftSubmission';
import { workVersionLabel } from './workVersionLabel';

/**
 *
 * TODO this route belongs in the sites extension
 *
 */

export const loader = async (args: Route.LoaderArgs) => {
  const ctx = await withSecureWorkContext(args, [workScopes.id.submissions.read]);

  const { workId, siteName, submissionVersionId } = args.params as {
    workId: string;
    submissionVersionId: string;
    siteName: string;
  };

  const draft = await loadDraft(
    ctx,
    { workId, siteName, submissionVersionId },
    new URL(args.request.url).searchParams,
  );
  if (draft) {
    return { ...draft, workTitle: ctx.workDTO.title };
  }

  // Get the submission for this work and site
  const submission = await getSubmissionForWorkAndSite(workId, siteName);
  if (!submission) {
    throw redirect(`/app/works/${workId}`);
  }

  // Get all submission versions for the table
  const submissionVersions = await getSubmissionVersionsForWorkAndSite(workId, siteName);
  if (submissionVersions.length === 0) {
    // Submission exists but only has draft versions (or none) that we intentionally hide.
    throw redirect(`/app/works/${workId}`);
  }

  // Get the specific version being viewed (and ensure it isn't a hidden draft version)
  const viewingVersion = await getSubmissionVersion(submissionVersionId);
  if (!viewingVersion) {
    throw redirect(`/app/works/${workId}`);
  }

  // Verify this version belongs to the correct work and site
  if (
    viewingVersion.work_version.work_id !== workId ||
    viewingVersion.submission.site.name !== siteName
  ) {
    throw redirect(`/app/works/${workId}`);
  }

  // If the requested version is draft/hidden (or otherwise not in the visible list),
  // redirect to the latest visible version.
  const isVisibleRequestedVersion = submissionVersions.some((v) => v.id === viewingVersion.id);
  if (!isVisibleRequestedVersion) {
    throw redirect(`/app/works/${workId}/site/${siteName}/submission/${submissionVersions[0].id}`);
  }

  // Get workflow configuration
  const workflow = getWorkflow(
    ctx.$config,
    registerExtensionWorkflows(extensions),
    submission.collection.workflow,
  );

  // The same DOI the site's public pages show for each version: a DOI registered on the
  // submission wins over the one the work arrived with.
  const viewingVersionDoi = resolveSiteWorkDoi({
    submission: submission.doi,
    workVersion: viewingVersion.work_version.doi,
    work: viewingVersion.work_version.work.doi,
  });

  const prisma = await getPrismaClient();
  const domains = await prisma.domain.findMany({
    where: { site_id: submission.site.id },
    select: { hostname: true, default: true },
  });
  const defaultDomain = getPrimaryDomain({ domains });

  // Construct published article URL using primary slug or work ID
  const publishedVersion = submissionVersions.find((v) => v.status === 'PUBLISHED');
  const primarySlug = submission.slugs?.find((s) => s.primary)?.slug;
  const articleSlugOrId = primarySlug || workId;
  const publishedArticleUrl =
    publishedVersion && defaultDomain?.hostname
      ? `https://${defaultDomain.hostname}/articles/${articleSlugOrId}`
      : null;

  const activities = await getSubmissionActivities(submission.id);

  return {
    mode: 'submission' as const,
    workId,
    siteName,
    submission,
    submissionVersions,
    viewingVersion,
    workflow,
    workTitle: ctx.workDTO.title,
    defaultDomain: defaultDomain?.hostname ?? null,
    viewingVersionDoi: viewingVersionDoi ?? null,
    publishedArticleUrl,
    activities,
  };
};

export const action = async (args: Route.ActionArgs) => {
  const ctx = await withSecureWorkContext(args, [workScopes.id.submissions.read]);
  const { workId, siteName, submissionVersionId } = args.params as {
    workId: string;
    submissionVersionId: string;
    siteName: string;
  };
  return draftAction(
    ctx,
    { workId, siteName, submissionVersionId },
    new URL(args.request.url).searchParams,
    await args.request.formData(),
  );
};

export const meta: Route.MetaFunction = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [
    {
      title: joinPageTitle(
        loaderData?.workTitle,
        loaderData?.siteName,
        'Submission',
        branding.title,
      ),
    },
  ];
};

function isDraftPage(loaderData: unknown): boolean {
  return (
    typeof loaderData === 'object' &&
    loaderData !== null &&
    'mode' in loaderData &&
    loaderData.mode === 'draft'
  );
}

export const handle: ReplacesWorkMenuHandle = { replacesWorkMenu: isDraftPage };

export default function WorkSubmissionDetailRoute({ loaderData }: Route.ComponentProps) {
  if (loaderData.mode === 'draft') {
    return (
      <>
        <DraftStepsMenu data={loaderData} />
        <MainWrapper hasSecondaryNav>
          <div className={WORK_ROUTE_CONTENT_CLASS}>
            <DraftSubmission
              key={loaderData.stepIndex}
              data={loaderData}
              workTitle={loaderData.workTitle || 'Untitled Work'}
            />
          </div>
        </MainWrapper>
      </>
    );
  }
  return <SubmissionDetail loaderData={loaderData} />;
}

type SubmissionDetailProps = {
  loaderData: Extract<Route.ComponentProps['loaderData'], { mode: 'submission' }>;
};

function SubmissionDetail({ loaderData }: SubmissionDetailProps) {
  const {
    workId,
    siteName,
    submission,
    submissionVersions,
    viewingVersion,
    workflow,
    workTitle,
    defaultDomain,
    viewingVersionDoi,
    publishedArticleUrl,
    activities,
  } = loaderData;
  const layout = useRouteLoaderData<typeof workLayoutLoader>('routes/app/works.$workId/route');
  const checkServices = useClientCheckServices();
  const worksCrumb = useMenuCrumb('works', { label: 'Works', href: '/app/works' });
  const { workVersion, versionNumber, workVersionNumberById } = useWorkVersion(
    viewingVersion.work_version_id,
  );
  if (!layout) return null;

  const submissionVersionNumberById = buildWorkVersionNumberByIdMap(submissionVersions);
  const hasChecksFeature = layout.userScopes.includes(scopes.app.works.checks.feature);
  const siteTitle = submission.site.title ?? siteName;
  const workBasePath = `/app/works/${workId}`;
  const statusChanges = getStatusChanges(activities, viewingVersion.id);
  const statusWarning = getSubmissionStatusWarning({
    workflow,
    status: viewingVersion.status,
    siteTitle,
  });
  const statusChange = getLatestStatusChange(activities, {
    submissionVersionId: viewingVersion.id,
    status: viewingVersion.status,
  });
  const laterVersion = getLaterSubmissionVersion(submissionVersions, viewingVersion.id);
  let newVersionAction: ReactNode = null;
  if (statusWarning?.nextStepTitle && layout.canUpload) {
    newVersionAction = (
      <NewVersionButton
        workBasePath={workBasePath}
        canResumeDraft={layout.canResumeDraft}
        resumeDraftVersionId={layout.resumeDraftVersionId}
        resumeDraftUploadPath={layout.resumeDraftUploadPath}
      />
    );
  }
  let nextStep: StatusWarningProps['nextStep'] | null = null;
  if (statusWarning) {
    nextStep = {
      kind: 'act',
      title: statusWarning.nextStepTitle ?? 'What to do next',
      message: statusWarning.message,
      action: newVersionAction,
    };
  }
  if (statusWarning && laterVersion) {
    nextStep = {
      kind: 'sent',
      versionNumber: submissionVersionNumberById[laterVersion.id],
      sentAt: laterVersion.date_created,
      href: `${workBasePath}/site/${siteName}/submission/${laterVersion.id}`,
    };
  }

  const truncatedTitle = workTitle
    ? workTitle.length > 32
      ? workTitle.substring(0, 32) + '...'
      : workTitle
    : 'Untitled Work';
  const breadcrumbs = [
    worksCrumb,
    { label: truncatedTitle, href: workBasePath },
    { label: siteTitle, isCurrentPage: true },
  ];

  return (
    <PageFrame wide breadcrumbs={breadcrumbs} className="pr-0 max-w-none">
      <div className="mt-4 space-y-12">
        <SubmissionStatusCard
          versionMenu={
            <SubmissionVersionMenu
              versions={submissionVersions}
              viewingId={viewingVersion.id}
              versionNumberById={submissionVersionNumberById}
              workflow={workflow}
              basePath={`${workBasePath}/site/${siteName}/submission`}
            />
          }
          submittedAt={viewingVersion.date_created}
          site={{
            title: siteTitle,
            description: submission.site.description,
            metadata: submission.site.metadata,
          }}
          domain={defaultDomain}
          workVersionLabel={workVersionLabel({
            versionNumber,
            date: workVersion?.date_created ?? viewingVersion.date_created,
          })}
          tracker={
            <>
              <StatusTracker
                stops={getStatusTrackerStops({
                  workflow,
                  status: viewingVersion.status,
                  submittedAt: viewingVersion.date_created,
                  statusChanges,
                })}
              />
              {statusWarning && nextStep && (
                <StatusWarning
                  title={statusWarning.title}
                  label={statusWarning.label}
                  requestedAt={statusChange?.date ?? null}
                  note={statusChange?.note ?? null}
                  nextStep={nextStep}
                />
              )}
            </>
          }
          footer={
            !statusWarning &&
            getSubmissionStatusMessage({
              workflow,
              status: viewingVersion.status,
              siteTitle,
            })
          }
        >
          {workVersion && (
            <SubmittedWorkCard
              key={workVersion.id}
              workVersion={workVersion}
              versionNumber={submissionVersionNumberById[viewingVersion.id]}
              doi={viewingVersionDoi}
              publishedArticleUrl={
                viewingVersion.status === 'PUBLISHED' ? publishedArticleUrl : null
              }
            />
          )}
          <SubmissionCategory collection={submission.collection} kind={submission.kind} />
          {hasChecksFeature && workVersion && (
            <section className="space-y-3">
              <h3 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
                Checks
              </h3>
              <SubmissionChecksSummary
                workVersion={workVersion}
                runs={layout.checkServiceRunsByWorkVersionId[workVersion.id] ?? []}
                checkServices={checkServices}
                versionNumberByVersionId={workVersionNumberById}
              />
            </section>
          )}
        </SubmissionStatusCard>
        <SubmissionTimeline
          submissionVersions={submissionVersions}
          activities={activities}
          checkRunsByWorkVersionId={hasChecksFeature ? layout.checkServiceRunsByWorkVersionId : {}}
          checkServices={checkServices}
          workflow={workflow}
          siteTitle={siteTitle}
          submissionVersionNumberById={submissionVersionNumberById}
          workVersionNumberById={workVersionNumberById}
          workBasePath={workBasePath}
        />
      </div>
    </PageFrame>
  );
}
