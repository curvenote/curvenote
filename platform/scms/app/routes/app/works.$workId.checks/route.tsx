import type { Route } from './+types/route';
import React, { useEffect, useState } from 'react';
import { useLocation, useRevalidator } from 'react-router';
import {
  withSecureWorkContext,
  makeDefaultWorkVersionMetadata,
  userHasWorkScope,
  userHasScope,
  type WorkVersionMetadata,
  type ChecksMetadataSection,
} from '@curvenote/scms-server';
import type { FileMetadataSection, ServiceRunEntry } from '@curvenote/scms-core';
import { GitBranch } from 'lucide-react';
import {
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  httpError,
  scopes,
  sortExtensionCheckServicesByExtensionName,
  formatDateWithRecentTime,
  formatDatetime,
  buildWorkVersionNumberByIdMap,
  Timeline,
  TimelineSection,
  CheckServiceRunTimelineItem,
  DateWithPopover,
  ui,
  ExtensionChecksAnalyticsEventKey,
  collectUniqueExtensionAnalyticsEventNames,
  filterExtensionsWithChecksEnabled,
  getCheckRunSummaryByKind,
} from '@curvenote/scms-core';
import { dbGetLatestNonDraftWorkVersion, formatWorkVersionDTO } from './db.server';
import { dbGetCheckServiceRunsByWorkVersionIds } from '../works.$workId/db.server';
import { checkServicesForUser } from '../works.$workId/checkServiceVisibility.server';
import { extensions } from '../../../extensions/client';
import { useClientCheckServices } from '../works.$workId/useClientCheckServices';
import { extensions as serverExtensions } from '../../../extensions/server';
import { RunCheckOnLatestVersionButton } from './RunCheckOnLatestVersionButton';
import { handleChecksRouteAction } from './checksAction.server';
import { shouldTrackWorkViewedOnLoader } from '@curvenote/scms-server';
import { useWorkCrumbs } from '../works.$workId/useWorkCrumbs';

const DISPATCHING_SKELETON_MS = 1500;

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withSecureWorkContext(args, [scopes.work.id.checks.read]);

  if (!userHasScope(ctx.user, scopes.app.works.checks.feature)) {
    throw httpError(404, 'Checks are not available');
  }

  if (!ctx.work.versions || ctx.work.versions.length === 0) {
    throw httpError(404, 'No work version found');
  }

  const nonDraftVersions = ctx.work.versions.filter((v) => !v.draft);
  if (nonDraftVersions.length === 0) {
    throw httpError(404, 'No finalized work version found');
  }

  const latestVersion = await dbGetLatestNonDraftWorkVersion(ctx.work.id);
  if (!latestVersion) {
    throw httpError(404, 'No finalized work version found');
  }

  const metadata = (latestVersion.metadata ??
    makeDefaultWorkVersionMetadata()) as WorkVersionMetadata &
    FileMetadataSection &
    ChecksMetadataSection;

  const latestNonDraftWorkVersion = formatWorkVersionDTO(ctx, ctx.work.id, latestVersion);

  const nonDraftVersionIds = nonDraftVersions.map((v) => v.id);
  // Runs of checks this user may not see never leave the server
  const { visible: pageCheckServices, hiddenIds: hiddenCheckServiceIds } = checkServicesForUser(
    ctx.$config,
    ctx.user,
    serverExtensions,
  );
  const runsByVersionId = await dbGetCheckServiceRunsByWorkVersionIds(nonDraftVersionIds, {
    excludeKinds: hiddenCheckServiceIds,
  });
  const { latestRunByServiceKind, previousRunsByServiceKind } = getCheckRunSummaryByKind(
    nonDraftVersions,
    runsByVersionId,
  );
  const latestVersionNumber =
    buildWorkVersionNumberByIdMap(nonDraftVersions)[latestNonDraftWorkVersion.id] ?? 0;

  // -------------------------------------------------------------------------
  // TEMPORARY (stepping-stone): service-manifest fallback for kinds with no run.
  //
  // Section header and activity components currently read the service manifest
  // (logo, title, ...) from each run's `serviceData.manifest`, which is only
  // stamped at execute time. The page renders a section for every check
  // service configured in the deployment (not just those in
  // `metadata.checks.enabled` for this work), so for any service without a
  // run we still want the correct logo + CTA. We ask each server extension
  // for its merged config and keep only the `manifest` here. The render path
  // below synthesizes `{ manifest }` as a stand-in `serviceData`.
  //
  // Remove this block (and the matching `fallbackManifest` logic in the
  // component) once the CTA rework lands and sections can render without a
  // run-derived manifest.
  // -------------------------------------------------------------------------
  const extensionByCheckServiceId = new Map<string, (typeof serverExtensions)[number]>();
  for (const ext of serverExtensions) {
    const services = ext.getChecks?.() ?? [];
    for (const svc of services) {
      extensionByCheckServiceId.set(svc.id, ext);
    }
  }
  // Mirror the list of services the page will render (same util the component
  // uses). Any service id that doesn't yet have a run needs a manifest fallback.
  const kindsNeedingManifest = pageCheckServices
    .map((s) => s.id)
    .filter((kind) => latestRunByServiceKind[kind] == null);
  const manifestByServiceKind: Record<string, unknown> = {};
  for (const kind of kindsNeedingManifest) {
    const ext = extensionByCheckServiceId.get(kind);
    if (!ext?.getExtensionConfiguration) continue;
    try {
      const cfg = await ext.getExtensionConfiguration(ctx);
      const m = (cfg as Record<string, unknown> | undefined)?.manifest;
      if (m && typeof m === 'object') {
        manifestByServiceKind[kind] = m;
      }
    } catch (err) {
      console.warn(`[works.$workId.checks] failed to load manifest fallback for kind=${kind}`, err);
    }
  }
  // ------------------------------- END TEMPORARY ---------------------------

  const enabledCheckKinds = metadata.checks?.enabled ?? [];
  const latestRunStatuses = Object.fromEntries(
    enabledCheckKinds.map((kind) => {
      const entry = latestRunByServiceKind[kind];
      return [kind, entry ? (entry.run.status ?? 'unknown') : 'none'];
    }),
  );
  const dispatching = new URL(args.request.url).searchParams.get('dispatching') === '1';

  if (shouldTrackWorkViewedOnLoader(args.request)) {
    const checksExtensions = filterExtensionsWithChecksEnabled(ctx.$config, serverExtensions);
    const pageViewEvents = collectUniqueExtensionAnalyticsEventNames(
      checksExtensions,
      ExtensionChecksAnalyticsEventKey.PAGE_VIEWED,
    );
    for (const eventName of pageViewEvents) {
      await ctx.trackEvent(eventName, {
        workId: ctx.work.id,
        workVersionId: latestNonDraftWorkVersion.id,
        enabledCheckKinds,
        latestRunStatuses,
        dispatching,
      });
    }
    if (pageViewEvents.length > 0) {
      await ctx.analytics.flush();
    }
  }

  return {
    work: ctx.workDTO,
    canDispatchChecks: userHasWorkScope(ctx.user, scopes.work.id.checks.dispatch, ctx.work.id),
    latestNonDraftWorkVersion,
    metadata,
    latestRunByServiceKind,
    previousRunsByServiceKind,
    manifestByServiceKind,
    latestVersionNumber,
  };
}

export async function action(args: Route.ActionArgs) {
  const ctx = await withSecureWorkContext(args, [scopes.work.id.checks.read]);
  const formData = await args.request.formData();
  return handleChecksRouteAction({ ctx, formData, serverExtensions });
}

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Check My Work', branding.title) }];
};

export default function CheckMyWorkPage({ loaderData }: Route.ComponentProps) {
  const breadcrumbs = useWorkCrumbs('Checks');
  const {
    work,
    canDispatchChecks,
    latestNonDraftWorkVersion,
    metadata,
    latestRunByServiceKind,
    previousRunsByServiceKind,
    manifestByServiceKind,
    latestVersionNumber,
  } = loaderData;
  const location = useLocation();
  const revalidator = useRevalidator();
  const dispatchingFromUpload = new URLSearchParams(location.search).get('dispatching') === '1';
  const [showDispatchingSkeletons, setShowDispatchingSkeletons] = useState(dispatchingFromUpload);

  const checkServices = useClientCheckServices();
  const sortedCheckServices = sortExtensionCheckServicesByExtensionName(checkServices, extensions);

  const basePath = `/app/works/${work.id}`;
  // Only the checks this user sees: a hidden one has no runs here, so it would look pending
  const visibleCheckKinds = new Set(checkServices.map((service) => service.id));
  const enabledCheckKinds = (metadata.checks?.enabled ?? []).filter((kind) =>
    visibleCheckKinds.has(kind),
  );
  const enabledCheckKindSet = new Set<string>(enabledCheckKinds);
  const hasPendingLatestRun = enabledCheckKinds.some(
    (kind) => latestRunByServiceKind[kind]?.workVersionId !== latestNonDraftWorkVersion.id,
  );
  const showDispatchingState = dispatchingFromUpload && hasPendingLatestRun;

  useEffect(() => {
    if (!dispatchingFromUpload) {
      setShowDispatchingSkeletons(false);
      return;
    }
    setShowDispatchingSkeletons(true);
    const timeout = window.setTimeout(() => {
      setShowDispatchingSkeletons(false);
      revalidator.revalidate();
    }, DISPATCHING_SKELETON_MS);
    return () => window.clearTimeout(timeout);
  }, [dispatchingFromUpload, location.search, revalidator]);

  useEffect(() => {
    if (!showDispatchingState) return;
    const interval = window.setInterval(() => {
      if (revalidator.state === 'idle') {
        revalidator.revalidate();
      }
    }, 2500);
    return () => window.clearInterval(interval);
  }, [showDispatchingState, revalidator]);

  const renderVersionBadge = (
    entry: ServiceRunEntry,
    { compact = false }: { compact?: boolean } = {},
  ) => (
    <ui.VersionTagBadge
      tag={`v${entry.versionNumber}`}
      title={`Created at: ${formatDatetime(entry.versionDateCreated)}`}
      titlePrefix="Version"
      icon={GitBranch}
      compact={compact}
    />
  );

  const renderWorkVersionDate = (entry: ServiceRunEntry) => {
    const versionDate = formatDateWithRecentTime(entry.versionDateCreated);
    return (
      <ui.SimpleTooltip
        title={`Created at: ${formatDatetime(entry.versionDateCreated)}`}
        side="top"
        sideOffset={6}
        delayDuration={1000}
      >
        <span className="inline-flex gap-1.5 items-center text-xs cursor-default text-muted-foreground">
          {versionDate}
        </span>
      </ui.SimpleTooltip>
    );
  };

  const renderTimelineVersionLabel = (entry: ServiceRunEntry) => (
    <span className="inline-flex flex-wrap gap-y-1 gap-x-2 items-center">
      {renderVersionBadge(entry)}
      {renderWorkVersionDate(entry)}
      <DateWithPopover
        date={entry.run.date_modified}
        dateCreated={entry.run.date_created}
        dateModified={entry.run.date_modified}
        className="text-xs text-muted-foreground"
      />
    </span>
  );

  return (
    <PageFrame
      wide
      title="Checks"
      breadcrumbs={breadcrumbs}
      description="Results of all check services run on the work are shown below. Each type of check is shown in a separate section and the most recent run is shown at the top. Where checks have been run on mulitple versions use the timeline to explore the history."
      className="max-w-none"
    >
      {showDispatchingState ? (
        <ui.Card className="mt-4 border ring-0 border-primary/30 bg-primary/5">
          <ui.CardContent className="py-4">
            <p className="text-sm font-medium">Checks are starting</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Your work has been confirmed and the selected checks are being dispatched. Results
              will appear here as soon as each check service creates its run.
            </p>
          </ui.CardContent>
        </ui.Card>
      ) : null}
      <div className="mt-4 space-y-12">
        {sortedCheckServices.map((service) => {
          const HeaderComponent = service.sectionHeaderComponent;
          const ActivityComponent = service.sectionActivityComponent;

          const latest = latestRunByServiceKind[service.id];
          const previous = previousRunsByServiceKind[service.id] ?? [];
          const isSelectedPendingService =
            enabledCheckKindSet.has(service.id) &&
            latest?.workVersionId !== latestNonDraftWorkVersion.id;

          if (showDispatchingSkeletons && isSelectedPendingService) {
            return (
              <div key={service.id} className="space-y-4">
                <ui.Card className="border border-dashed ring-0">
                  <ui.CardContent className="py-6">
                    <div className="space-y-4 animate-pulse">
                      <div className="flex gap-4 justify-between items-center">
                        <div className="space-y-2">
                          <div className="w-40 h-4 rounded bg-muted" />
                          <div className="w-64 h-3 rounded bg-muted" />
                        </div>
                        <div className="w-28 h-8 rounded bg-muted" />
                      </div>
                      <div className="h-20 rounded bg-muted/70" />
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">Starting {service.name}...</p>
                  </ui.CardContent>
                </ui.Card>
              </div>
            );
          }

          const runData = latest?.run.data;
          const runServiceData =
            runData != null && typeof runData === 'object' && 'serviceData' in runData
              ? (runData as { serviceData: unknown }).serviceData
              : undefined;
          // TEMPORARY (stepping-stone): see loader block of the same name.
          // When a kind has no run yet, fall back to a synthetic serviceData
          // object carrying just the manifest so the header logo / CTA can
          // render. Remove alongside the loader block once the CTA rework lands.
          const fallbackManifest = manifestByServiceKind[service.id];
          const serviceMetadata: unknown =
            runServiceData ??
            (fallbackManifest ? ({ manifest: fallbackManifest } as any) : undefined);

          const workVersionIdForActivity = latest?.workVersionId ?? latestNonDraftWorkVersion.id;
          const isLatestRunOnOlderVersion =
            latest != null && latest.workVersionId !== latestNonDraftWorkVersion.id;
          const headerAction =
            canDispatchChecks && isLatestRunOnOlderVersion ? (
              <RunCheckOnLatestVersionButton
                actionPath={service.checksActionPath ?? `${basePath}/checks`}
                workVersionId={latestNonDraftWorkVersion.id}
                checkServiceId={service.id}
                versionNumber={latestVersionNumber}
              />
            ) : null;

          return (
            <div key={service.id} className="space-y-4">
              <HeaderComponent tag={null} action={headerAction} metadata={serviceMetadata} />
              <div className="space-y-0">
                <ui.Card>
                  <ui.CardContent className="py-4">
                    <ActivityComponent
                      metadata={
                        serviceMetadata as WorkVersionMetadata &
                          FileMetadataSection &
                          ChecksMetadataSection
                      }
                      workVersionId={workVersionIdForActivity}
                      checkRunId={latest?.run.id}
                      canDispatchChecks={canDispatchChecks}
                      remoteStatusActionPath={
                        canDispatchChecks
                          ? (service.checksActionPath ?? `${basePath}/checks`)
                          : undefined
                      }
                      checkRunDateModified={latest?.run.date_modified}
                    />
                  </ui.CardContent>
                  {latest ? (
                    <div className="flex gap-2 justify-start items-center py-1.5 pr-6 pl-3 border-t border-border">
                      {renderVersionBadge(latest, { compact: true })}
                      {renderWorkVersionDate(latest)}
                    </div>
                  ) : null}
                </ui.Card>
                {previous.length > 0 && (
                  <Timeline className="ml-3" nested lineBottomClassName="-bottom-2">
                    {previous.map((entry) => (
                      <TimelineSection
                        key={entry.workVersionId}
                        label={renderTimelineVersionLabel(entry)}
                        icon={<span className="block size-5 shrink-0" aria-hidden />}
                        stacked
                      >
                        <CheckServiceRunTimelineItem
                          run={entry.run}
                          checkService={service}
                          basePath={basePath}
                          canDispatchChecks={canDispatchChecks}
                          hideDate
                          hideIcon
                        />
                      </TimelineSection>
                    ))}
                  </Timeline>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </PageFrame>
  );
}
