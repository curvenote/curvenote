import type { Route } from './+types/route';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';
import { Outlet, useMatches } from 'react-router';
import {
  withSecureWorkContext,
  cloneDraftWorkVersionFromSource,
  dbCreateDraftWorkVersion,
  metadataForNewDraftFileWorkVersion,
  userCanSubmitToSite,
  userHasScope,
  userHasWorkScope,
  works,
  scopeHolderFor,
  getPrismaClient,
  SiteContextWithUser,
  createWorkVersionPreviewToken,
  sites,
} from '@curvenote/scms-server';
import { seedArticleDraftMetadataFromSource } from './seedArticleDraftMetadata.server';
import { replacesWorkMenu } from './replacesWorkMenu';
import { Prisma } from '@curvenote/scms-db';
import {
  MainWrapper,
  SecondaryNav,
  getBrandingFromMetaMatches,
  joinPageTitle,
  TrackEvent,
  getWorkflows,
  registerExtensionWorkflows,
  getExtensionCheckServicesFromServerConfig,
  loadCheckMaintenanceByServiceIds,
  CheckMaintenanceProvider,
  scopes,
  resolveCreateNewVersionOption,
  invokeExtensionCreateWorkVersion,
  resolveSubmitToSiteExtension,
  BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID,
  buildWorkVersionNumberByIdMap,
  WorkContents,
  workCreateOptionsForResume,
  isOnCreateFormPath,
  resolveDraftResumePath,
  resolveExtensionTimelineDescriptors,
  getEnabledExtensionConfigs,
  getSiteFormTemplate,
  isSubmissionPagePath,
} from '@curvenote/scms-core';
import { buildMenu } from './menu';
import { getWorkVersionContentKinds } from './contentKinds';
import { latestPublishedVersion } from './versionFiles';
import {
  dbAttachMetadataToWorkVersions,
  dbGetCheckServiceRunsByWorkVersionIds,
  dbGetLinkedJobsByWorkVersionIds,
  dbGetLatestWorkVersionForWork,
  dbGetWorkActivities,
  dbGetWorkOwnerName,
  dbGetWorkVersionsWithSubmissionVersions,
  dbGetSubmitToSites,
} from './db.server';
import { dbGetWorkUsers, dtoWorkUsers } from '../works.$workId.users/db.server';
import { WorkHeader } from '@curvenote/app-shell';
import { getUniqueSubmissions } from './utils.server';
import {
  computeCanResumeDraftUpload,
  getLicenseDisplayFromMetadata,
  resolveWorkVersionDoi,
  signVersionFilesForClient,
} from './metadata.server';
import type { WorkVersionContentCardData, WorkVersionForDetailsClient } from './types';
import { extensions } from '../../../extensions/client';
import { extensions as serverExtensions } from '../../../extensions/server';
import { WORK_ROUTE_CONTENT_CLASS } from './workRouteLayout';
import { exportToPdfAction, retryWebConversionAction } from './actionHelpers.server';
import {
  getSubmitToSiteLatestVersionPolicyError,
  isSiteAvailableForWorkSubmit,
  SubmitToSiteConfigError,
  SubmitToSiteForbiddenError,
  dbFindSubmissionForSubmit,
  opensDraftItCannotFinish,
  submitWorkVersionToSite,
  workSiteSubmitLockKey,
  type DraftPermission,
} from './submitToSite.server';
import { buildSubmitToVenue } from './submitToVenue';
import { submitToSiteDeps } from './submitToSiteDeps.server';
import { loadWorkRelationsForTimeline } from './relations.server';
import { z } from 'zod';
import { zfd } from 'zod-form-data';

const WorkActionIntentSchema = zfd.formData({
  intent: zfd.text(
    z.enum([
      'export-to-pdf',
      'retry-web-conversion',
      'get-drafts-for-work',
      'create-new-version',
      'submit-to-site',
      'archive',
      'unarchive',
    ]),
  ),
  siteName: zfd.text(z.string().optional()),
  workVersionId: zfd.text(z.string().optional()),
});

type WorkContext = Awaited<ReturnType<typeof withSecureWorkContext>>;

function draftPermission(ctx: WorkContext, siteName: string): DraftPermission {
  return {
    form: getSiteFormTemplate(ctx.$config, serverExtensions, siteName),
    canFinishDraft: userHasWorkScope(ctx.user, scopes.work.id.submissions.submit, ctx.work.id),
  };
}

export async function action(args: ActionFunctionArgs) {
  const formData = await args.request.formData();
  const parsed = WorkActionIntentSchema.safeParse(formData);
  if (!parsed.success) {
    return data(
      { error: { type: 'general' as const, message: 'Invalid form data' } },
      { status: 400 },
    );
  }

  const { intent, siteName, workVersionId } = parsed.data;
  const ctx = await withSecureWorkContext(args, [scopes.work.id.read]);

  if (intent === 'get-drafts-for-work') {
    const latest = await dbGetLatestWorkVersionForWork(ctx.work.id);
    const versionNumberById = buildWorkVersionNumberByIdMap(ctx.work.versions ?? []);
    const drafts = latest?.draft
      ? [
          {
            workId: ctx.work.id,
            workVersionId: latest.id,
            workTitle: latest.title || 'Untitled Work',
            dateModified: latest.date_modified,
            dateCreated: latest.date_created,
            versionNumber: versionNumberById[latest.id],
          },
        ]
      : [];
    return { success: true, intent, drafts };
  }

  if (intent === 'create-new-version') {
    if (!userHasScope(ctx.user, scopes.app.works.upload)) {
      return data({ success: false, intent, error: 'Upload scope required' }, { status: 403 });
    }
    // The feature flag lets a user upload at all; adding a version needs a role that updates the work.
    if (!userHasWorkScope(ctx.user, scopes.work.id.update, ctx.work.id)) {
      return data(
        {
          success: false,
          intent,
          error: 'You do not have permission to add a version to this work',
        },
        { status: 403 },
      );
    }
    try {
      const latestNonDraft = ctx.work.versions?.find((v) => !v.draft);
      const [latestNonDraftWithMetadata] = latestNonDraft
        ? await dbAttachMetadataToWorkVersions([latestNonDraft])
        : [];
      const workTitle = latestNonDraft?.title ?? ctx.workDTO?.title ?? '';
      const sourceMetadata = (latestNonDraftWithMetadata?.metadata ?? {}) as Record<
        string,
        unknown
      >;
      const extensionConfigs = Object.fromEntries(
        Object.entries(getEnabledExtensionConfigs(ctx.$config)).map(([key, value]) => [
          key,
          { routes: value?.routes ?? false },
        ]),
      );
      const resolved = resolveCreateNewVersionOption(
        sourceMetadata,
        extensionConfigs,
        serverExtensions,
        scopeHolderFor(ctx.user),
      );
      if (!resolved.ok) {
        return data({ success: false, intent, error: resolved.error }, { status: resolved.status });
      }
      const resolvedOption = resolved.option;

      if (resolvedOption.extensionId) {
        const extResult = await invokeExtensionCreateWorkVersion(
          serverExtensions,
          resolvedOption.extensionId,
          {
            ctx,
            workId: ctx.work.id,
            sourceVersionMetadata: sourceMetadata,
            defaultTitle: workTitle,
          },
        );
        if (!extResult) {
          return data(
            {
              success: false,
              intent,
              error: `No handler registered for create option "${resolvedOption.id}"`,
            },
            { status: 500 },
          );
        }
        if (!extResult.success) {
          return data(
            {
              success: false,
              intent,
              error: extResult.error ?? 'Failed to create new version',
            },
            { status: 500 },
          );
        }
        return {
          success: true,
          intent: 'create-new-version',
          workId: ctx.work.id,
          workVersionId: extResult.workVersionId,
          redirectPath: extResult.redirectPath,
        };
      }

      if (resolvedOption.id !== BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID) {
        return data(
          {
            success: false,
            intent,
            error: `Unsupported create option "${resolvedOption.id}"`,
          },
          { status: 500 },
        );
      }

      if (latestNonDraft) {
        const result = await cloneDraftWorkVersionFromSource(ctx, {
          workId: ctx.work.id,
          sourceWorkVersionId: latestNonDraft.id,
          source: 'work-details',
          seedMetadataFromSource: seedArticleDraftMetadataFromSource,
        });
        return {
          success: true,
          intent: 'create-new-version',
          workId: result.workId,
          workVersionId: result.workVersionId,
        };
      }

      const result = await dbCreateDraftWorkVersion(
        ctx,
        ctx.work.id,
        'work-details',
        workTitle,
        metadataForNewDraftFileWorkVersion(),
      );
      return {
        success: true,
        intent: 'create-new-version',
        workId: result.workId,
        workVersionId: result.workVersionId,
      };
    } catch (error) {
      console.error('Failed to create new draft version:', error);
      return data(
        {
          success: false,
          intent,
          error: error instanceof Error ? error.message : 'Failed to create new version',
        },
        { status: 500 },
      );
    }
  }

  if (intent === 'archive' || intent === 'unarchive') {
    if (!userHasScope(ctx.user, scopes.app.works.archive.feature)) {
      return data(
        { success: false, intent, error: 'Archiving works is not available' },
        { status: 403 },
      );
    }
    try {
      await works.setArchived(ctx, ctx.work.id, intent === 'archive');
      return { success: true, intent };
    } catch (error) {
      if (error instanceof Response) {
        return data({ success: false, intent, error: error.statusText }, { status: error.status });
      }
      console.error('Failed to archive or unarchive work:', error);
      return data({ success: false, intent, error: 'Could not update the work' }, { status: 500 });
    }
  }

  if (intent === 'submit-to-site') {
    if (!userHasScope(ctx.user, scopes.app.works.submitToSite)) {
      return data(
        { success: false, intent, error: 'Submit to site scope required' },
        { status: 403 },
      );
    }
    if (!userHasWorkScope(ctx.user, scopes.work.id.submissions.create, ctx.work.id)) {
      return data(
        { success: false, intent, error: 'You do not have permission to submit this work' },
        { status: 403 },
      );
    }
    if (!siteName) {
      return data({ success: false, intent, error: 'Site is required' }, { status: 400 });
    }

    try {
      const prisma = await getPrismaClient();
      const site = await prisma.site.findUnique({
        where: { name: siteName },
        include: {
          domains: true,
          submissionKinds: true,
          collections: {
            orderBy: [{ default: 'desc' }, { date_created: 'desc' }],
            include: { kindsInCollection: { include: { kind: true } } },
          },
        },
      });
      if (!site) {
        return data(
          { success: false, intent, error: 'Selected site does not exist' },
          { status: 400 },
        );
      }
      if (!userCanSubmitToSite(ctx.user, site, serverExtensions)) {
        return data(
          { success: false, intent, error: 'You do not have permission to submit to this site' },
          { status: 403 },
        );
      }

      // TEMPORARY(submit-to-site): Only the latest non-draft version may be submitted.
      const latestNonDraftVersion = await prisma.workVersion.findFirst({
        where: { work_id: ctx.work.id, draft: false },
        orderBy: { date_created: 'desc' },
        select: { id: true },
      });
      if (!latestNonDraftVersion) {
        return data(
          { success: false, intent, error: 'No completed work version is available to submit' },
          { status: 400 },
        );
      }
      const latestVersionPolicyError = getSubmitToSiteLatestVersionPolicyError(
        workVersionId,
        latestNonDraftVersion.id,
      );
      if (latestVersionPolicyError) {
        return data({ success: false, intent, error: latestVersionPolicyError }, { status: 400 });
      }
      const selectedVersion = latestNonDraftVersion;

      const submitExt = resolveSubmitToSiteExtension(serverExtensions, siteName);
      if (submitExt) {
        // Serialize concurrent delegated submits with the same advisory lock the
        // central path uses, so a double submit can't race the extension's own
        // existing-submission dedup (e.g. two DRAFT submissions for one work+site).
        // The lock is held for the extension call and released when the wrapping
        // transaction settles. The timeout is generous because a timeout releases
        // the lock while the un-cancellable extension call keeps running.
        const extLockKey = workSiteSubmitLockKey(ctx.work.id, site.id);
        const extResult = await prisma.$transaction(
          async (tx) => {
            await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${extLockKey}))`);
            return submitExt.submitToSite!({
              ctx,
              workId: ctx.work.id,
              workVersionId: selectedVersion.id,
              siteName,
            });
          },
          { timeout: 60_000 },
        );
        if (!extResult?.success) {
          return data(
            {
              success: false,
              intent,
              error: extResult?.error ?? 'Extension failed to create submission',
            },
            { status: 500 },
          );
        }
        return {
          success: true,
          intent: 'submit-to-site',
          siteName,
          submissionVersionId: extResult.submissionVersionId,
          redirectPath: extResult.redirectPath,
        };
      }

      const siteCtx = new SiteContextWithUser(ctx, site);
      const lockKey = workSiteSubmitLockKey(ctx.work.id, site.id);
      const pendingNotifications: Array<() => Promise<void>> = [];

      const result = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

        return submitWorkVersionToSite(
          {
            ...draftPermission(ctx, siteName),
            findExistingSubmission: () =>
              dbFindSubmissionForSubmit(tx, ctx.work.id, site.id, selectedVersion.id),
          },
          submitToSiteDeps({
            siteCtx,
            site,
            tx,
            workVersionId: selectedVersion.id,
            pendingNotifications,
          }),
          selectedVersion.id,
          siteName,
        );
      });

      for (const notify of pendingNotifications) {
        await notify();
      }

      return result;
    } catch (error) {
      if (error instanceof SubmitToSiteForbiddenError) {
        return data({ success: false, intent, error: error.message }, { status: 403 });
      }
      if (error instanceof SubmitToSiteConfigError) {
        return data({ success: false, intent, error: error.message }, { status: 400 });
      }
      // P2028: the wrapping transaction timed out. The advisory lock is released but
      // the underlying submit (e.g. an extension call) may still complete, so warn
      // the user against blindly retrying instead of returning a generic failure.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2028') {
        console.error('Submit work to site transaction timed out:', error);
        return data(
          {
            success: false,
            intent,
            error:
              'The submission timed out but may still be processing. Check the site for a new submission before retrying.',
          },
          { status: 500 },
        );
      }
      console.error('Failed to submit work to site:', error);
      return data(
        {
          success: false,
          intent,
          error: error instanceof Error ? error.message : 'Failed to submit work to site',
        },
        { status: 500 },
      );
    }
  }

  if (intent === 'export-to-pdf') {
    return exportToPdfAction(ctx, formData);
  }

  if (intent === 'retry-web-conversion') {
    if (!userHasWorkScope(ctx.user, scopes.work.id.update, ctx.work.id)) {
      return data(
        { success: false, intent, error: 'You do not have permission to convert this work' },
        { status: 403 },
      );
    }
    return retryWebConversionAction(ctx, formData);
  }

  return data({ error: { type: 'general' as const, message: 'Unknown intent' } }, { status: 400 });
}

export const loader = async (args: LoaderFunctionArgs) => {
  const ctx = await withSecureWorkContext(args, [scopes.work.id.read]);

  const { workId } = args.params;
  if (!workId) return redirect('/app/works');

  const workVersions = await dbGetWorkVersionsWithSubmissionVersions(ctx.work.id);
  if (!workVersions) throw redirect('/app/works');

  const workVersionsWithMetadata = await dbAttachMetadataToWorkVersions(workVersions);

  const isDraftOnlyWork =
    workVersionsWithMetadata.length > 0 && workVersionsWithMetadata.every((v) => v.draft);

  const url = new URL(args.request.url);
  const pathname = url.pathname;
  const resumeOptions = workCreateOptionsForResume(extensions);
  const isOnUploadRoute = isOnCreateFormPath(pathname, workId, resumeOptions);
  const includeDraftSubmissions = url.searchParams.get('drafts') === 'true';

  // Draft-only works should route users into the upload flow, not the details pages.
  if (isDraftOnlyWork) {
    const isDetailsLikePath =
      pathname === `/app/works/${workId}` ||
      pathname === `/app/works/${workId}/` ||
      pathname.startsWith(`/app/works/${workId}/details`) ||
      pathname.startsWith(`/app/works/${workId}/users`) ||
      pathname.startsWith(`/app/works/${workId}/work-integrity`) ||
      pathname.startsWith(`/app/works/${workId}/site/`);

    if (!isOnUploadRoute && isDetailsLikePath) {
      const firstVersion = workVersionsWithMetadata[0];
      throw redirect(
        await resolveDraftResumePath({
          workId,
          workVersionId: firstVersion.id,
          metadata: firstVersion.metadata,
          options: resumeOptions,
          serverExtensions,
          ctx,
        }),
      );
    }
  }

  // Default index redirect (preserve query string e.g. ?drafts=true).
  if (pathname === `/app/works/${workId}` || pathname === `/app/works/${workId}/`) {
    throw redirect(`/app/works/${workId}/details${url.search}`);
  }

  const submissions = getUniqueSubmissions(workVersionsWithMetadata, {
    includeDrafts: includeDraftSubmissions,
  });
  const workflowNames = submissions.map((s) => s.collection.workflow);

  // TODO we could filter workflows based on the work versions
  const workflows = Object.fromEntries(
    Object.entries(getWorkflows(ctx.$config, registerExtensionWorkflows(extensions))).filter(
      ([name]) => workflowNames.includes(name),
    ),
  );

  await ctx.trackEvent(TrackEvent.WORK_VIEWED, {
    workId: ctx.work.id,
    workTitle: ctx.workDTO.title,
    versionCount: workVersionsWithMetadata.length,
    submissionCount: submissions.length,
    isDraft: workVersionsWithMetadata.length === 1 && workVersionsWithMetadata[0].draft,
  });

  await ctx.analytics.flush();

  const versionIds = workVersionsWithMetadata.map((v) => v.id);
  // The feature flags, and a role on this work that lets the user add versions and submissions.
  const canUpload =
    userHasScope(ctx.user, scopes.app.works.upload) &&
    userHasWorkScope(ctx.user, scopes.work.id.update, ctx.work.id);
  const canSubmitToSite =
    userHasScope(ctx.user, scopes.app.works.submitToSite) &&
    userHasWorkScope(ctx.user, scopes.work.id.submissions.create, ctx.work.id);

  const latestVersion = workVersionsWithMetadata[0];
  const latestNonDraftWithMetadata = latestPublishedVersion(workVersionsWithMetadata);

  const canResumeDraft = computeCanResumeDraftUpload(canUpload, latestVersion);
  const resumeDraftVersionId = canResumeDraft ? latestVersion?.id : undefined;

  let resumeDraftUploadPath: string | undefined;
  if (canResumeDraft && resumeDraftVersionId) {
    resumeDraftUploadPath = await resolveDraftResumePath({
      workId: ctx.work.id,
      workVersionId: resumeDraftVersionId,
      metadata: latestVersion?.metadata,
      options: resumeOptions,
      serverExtensions,
      ctx,
      from: 'details',
    });
  }

  const latestNonDraftContentCard: WorkVersionContentCardData | null = latestNonDraftWithMetadata
    ? {
        title: latestNonDraftWithMetadata.title,
        authors: latestNonDraftWithMetadata.authors,
        author_details: latestNonDraftWithMetadata.author_details,
        doi: resolveWorkVersionDoi(latestNonDraftWithMetadata.doi, ctx.work.doi),
        license: getLicenseDisplayFromMetadata(latestNonDraftWithMetadata.metadata),
        contentKinds: getWorkVersionContentKinds(latestNonDraftWithMetadata),
      }
    : null;

  // Sign file URLs for versions that have metadata.files (timeline download links only).
  const versionsForClient: WorkVersionForDetailsClient[] = await Promise.all(
    workVersionsWithMetadata.map(async (version) => {
      const { metadata, ...rest } = version;
      const fileMetadata = await signVersionFilesForClient(version, metadata, ctx);
      return fileMetadata ? { ...rest, metadata: fileMetadata } : rest;
    }),
  );

  const extensionTimelineDescriptors = await resolveExtensionTimelineDescriptors(
    ctx.$config,
    serverExtensions,
    {
      ctx,
      surface: 'work-version',
      workVersions: workVersionsWithMetadata.map((version) => ({
        id: version.id,
        work_id: version.work_id,
        date_created: version.date_created,
        date_modified: version.date_modified,
        draft: version.draft,
        metadata: version.metadata,
      })),
    },
  );

  const canGenerateWebVersion = userHasScope(
    ctx.user,
    scopes.app.works.webArticleGeneration,
    undefined,
    { ignoreSystemAdmin: true },
  );
  // Retry starts a new conversion, so it also needs a role that can update the work, as the action does.
  const canRetryWebConversion =
    canGenerateWebVersion && userHasWorkScope(ctx.user, scopes.work.id.update, ctx.work.id);
  // Generation implies preview; system admins can preview without an explicit grant.
  const canPreviewWebVersion =
    canGenerateWebVersion || userHasScope(ctx.user, scopes.app.works.webArticlePreview);
  const webVersionPreviewSignatures: Record<string, string> = {};
  if (canPreviewWebVersion) {
    for (const version of versionsForClient) {
      const hasMystWeb =
        Boolean(version.cdn?.trim()) &&
        Boolean(version.cdn_key?.trim()) &&
        Array.isArray(version.contains) &&
        version.contains.includes(WorkContents.MYST);
      if (!hasMystWeb) continue;
      webVersionPreviewSignatures[version.id] = createWorkVersionPreviewToken(
        version.id,
        ctx.$config.api.previewIssuer,
        ctx.$config.api.previewSigningSecret,
      );
    }
  }

  const canOpenDrafts = await sites.submissions.drafts.userCanChangeDraft(ctx.user, ctx.work.id);
  const openDrafts = canOpenDrafts
    ? await sites.submissions.drafts.dbGetUserFormDraftsOnWork(ctx.work.id, ctx.user.id)
    : [];
  const hidesWorkMenu = isOnUploadRoute && !isSubmissionPagePath(pathname, workId);
  const workOwnerName = await dbGetWorkOwnerName(ctx.work.id);
  const activities = await dbGetWorkActivities(ctx.work.id);
  const relations = await loadWorkRelationsForTimeline(ctx, ctx.work.id);
  const checkServiceRunsByWorkVersionId = await dbGetCheckServiceRunsByWorkVersionIds(versionIds);

  const work = latestNonDraftWithMetadata
    ? works.formatWorkDTO(ctx, ctx.work, latestNonDraftWithMetadata)
    : ctx.workDTO;
  const usersDbo = await dbGetWorkUsers(ctx.work.id);
  const users = usersDbo ? dtoWorkUsers(usersDbo) : [];

  const checkServices = getExtensionCheckServicesFromServerConfig(ctx.$config, serverExtensions);
  const maintenanceByServiceId = await loadCheckMaintenanceByServiceIds(
    ctx,
    serverExtensions,
    checkServices.map((service) => service.id),
  );
  const offer = {
    extensions: serverExtensions,
    workSubmittedSiteIds: new Set(submissions.map((submission) => submission.site_id)),
    refusesCentralSubmit: (name: string) => opensDraftItCannotFinish(draftPermission(ctx, name)),
    submitsThroughExtension: (name: string) =>
      resolveSubmitToSiteExtension(serverExtensions, name) != null,
  };
  const availableSites = canSubmitToSite
    ? (await dbGetSubmitToSites()).filter((site) =>
        isSiteAvailableForWorkSubmit(ctx.user, site, offer),
      )
    : [];
  const submitToVenue = buildSubmitToVenue(workVersionsWithMetadata, availableSites);

  const hasArchiveFeature = userHasScope(ctx.user, scopes.app.works.archive.feature);

  return {
    userScopes: ctx.scopes,
    canReadUsers: userHasWorkScope(ctx.user, scopes.work.id.users.read, ctx.work.id),
    canDispatchChecks: userHasWorkScope(ctx.user, scopes.work.id.checks.dispatch, ctx.work.id),
    hasArchiveFeature,
    canArchive:
      hasArchiveFeature && userHasWorkScope(ctx.user, scopes.work.id.archive, ctx.work.id),
    archived: ctx.work.archived,
    workflows,
    work,
    versions: versionsForClient,
    webVersionPreviewSignatures,
    canPreviewWebVersion,
    canGenerateWebVersion,
    canRetryWebConversion,
    extensionTimelineDescriptors,
    submissions: submissions ?? [],
    openDrafts,
    linkedJobsByWorkVersionId: dbGetLinkedJobsByWorkVersionIds(versionIds),
    workOwnerName,
    activities,
    relations,
    checkServiceRunsByWorkVersionId,
    canUpload,
    canResumeDraft,
    resumeDraftVersionId,
    resumeDraftUploadPath,
    latestNonDraftContentCard,
    users,
    canSubmitToSite,
    submitToVenue,
    isOnUploadRoute: hidesWorkMenu,
    maintenanceByServiceId,
  };
};

export const meta: Route.MetaFunction = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle(loaderData?.work?.title, 'Work Details', branding.title) }];
};

export function shouldRevalidate({
  formData,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const intent = formData?.get('intent');
  if (intent === 'get-drafts-for-work' || intent === 'create-new-version') {
    return false;
  }
  return defaultShouldRevalidate;
}

/** The names of a work's authors, for its menu's header. */
function authorNames(authors: unknown[] | undefined): string[] {
  return (authors ?? [])
    .map((author) =>
      typeof author === 'string' ? author : (author as { name?: string } | null)?.name,
    )
    .filter((name): name is string => !!name);
}

export default function WorkLayout({ loaderData }: Route.ComponentProps) {
  const {
    work,
    versions,
    submissions,
    openDrafts,
    userScopes,
    canReadUsers,
    isOnUploadRoute,
    maintenanceByServiceId,
  } = loaderData;

  const isDrafting = versions.length > 0 && versions.every((v) => v.draft);
  const showSecondaryNav = !isDrafting && !isOnUploadRoute;
  const pageDrawsItsOwnMenu = replacesWorkMenu(useMatches());
  const menu = buildMenu({
    baseUrl: `/app/works/${work.id}`,
    drafting: isDrafting,
    submissions,
    openDrafts,
    userScopes,
    canReadUsers,
  });

  if (pageDrawsItsOwnMenu) {
    return (
      <CheckMaintenanceProvider maintenanceByServiceId={maintenanceByServiceId}>
        <Outlet />
      </CheckMaintenanceProvider>
    );
  }

  return (
    <CheckMaintenanceProvider maintenanceByServiceId={maintenanceByServiceId}>
      <>
        {showSecondaryNav && (
          <SecondaryNav
            contents={menu}
            title={isDrafting ? 'Work Details' : 'Work'}
            icon="work.details"
            extensions={extensions}
            header={
              !isDrafting ? (
                <WorkHeader
                  title={work.title || 'Untitled work'}
                  authors={authorNames(work.authors)}
                  thumbnail={work.links.thumbnail}
                  to={`/app/works/${work.id}`}
                />
              ) : undefined
            }
          />
        )}
        <MainWrapper hasSecondaryNav={showSecondaryNav}>
          <div className={WORK_ROUTE_CONTENT_CLASS}>
            <Outlet />
          </div>
        </MainWrapper>
      </>
    </CheckMaintenanceProvider>
  );
}
