import { useMemo } from 'react';
import { GitBranch } from 'lucide-react';
import { useSearchParams } from 'react-router';
import {
  formatDate,
  scopes,
  ui,
  Timeline,
  TimelineActivitiesToggle,
  TimelineActivitiesVisibilityProvider,
  ActivityTimelineItem,
  CheckServiceRunTimelineItem,
  ExtensionTimelineItemRenderer,
  TimelineSection,
  useTimelineActivitiesVisibility,
  buildWorkVersionNumberByIdMap,
  compareWorkVersionsByDateCreatedDesc,
  WorkContents,
  buildExtensionTimelineEntriesForWorkVersion,
  isUnfinishedVersionStatus,
} from '@curvenote/scms-core';
import type { WorkVersionForDetailsClient } from '../works.$workId/types';
import type { WorkActivityRow, CheckServiceRunRow } from '../works.$workId/db.server';
import type {
  Workflow,
  ClientExtensionCheckService,
  RegisteredExtensionTimelineItem,
  ExtensionTimelineItemDescriptor,
  ExtensionTimelineItemProps,
  ClientExtensionTimelineItem,
} from '@curvenote/scms-core';
import type { LinkedJobsByWorkVersionId } from './types';
import { VersionCreatedTimelineItem } from './timeline/VersionCreatedTimelineItem';
import { SubmissionTimelineItem } from './timeline/SubmissionTimelineItem';
import { WebVersionCreatedTimelineItem } from './timeline/WebVersionCreatedTimelineItem';
import { WorkRelationTimelineItem } from './timeline/WorkRelationTimelineItem';
import type { WorkRelationTimelineRow } from '../works.$workId/relations.server';
import { compareTimelineEntries } from './timelineEntrySort';
import {
  groupActivitiesByWorkVersion,
  groupRelationsByWorkVersion,
  isArchiveActivity,
} from './timelineActivities';

type SubmissionVersionRow = WorkVersionForDetailsClient['submissionVersions'][number];

/** Unified timeline entry for chronological sorting. Date is ISO-like for sort order (newest first). */
type TimelineEntry =
  | {
      kind: 'work-version';
      date: string;
      key: string;
      version: WorkVersionForDetailsClient;
    }
  | {
      kind: 'web-version';
      date: string;
      key: string;
      version: WorkVersionForDetailsClient;
    }
  | {
      kind: 'submission';
      date: string;
      key: string;
      submissionVersion: SubmissionVersionRow;
    }
  | {
      kind: 'activity';
      date: string;
      key: string;
      activity: WorkActivityRow;
    }
  | {
      kind: 'relation';
      date: string;
      key: string;
      relation: WorkRelationTimelineRow;
    }
  | {
      kind: 'check-service-run';
      date: string;
      key: string;
      run: CheckServiceRunRow;
      version: WorkVersionForDetailsClient;
    }
  | {
      kind: 'extension-timeline-item';
      date: string;
      key: string;
      sortRank: number;
      extensionId: string;
      definition: ClientExtensionTimelineItem;
      props: ExtensionTimelineItemProps;
    };

function isWebVersionAvailable(version: WorkVersionForDetailsClient): boolean {
  return (
    Boolean(version.cdn?.trim()) &&
    Boolean(version.cdn_key?.trim()) &&
    Array.isArray(version.contains) &&
    version.contains.includes(WorkContents.MYST)
  );
}

/** Candidate for a Web Version timeline row: finalized version with CDN storage (sources may exist). */
function shouldIncludeWebVersionEntry(version: WorkVersionForDetailsClient): boolean {
  return !version.draft && Boolean(version.cdn?.trim()) && Boolean(version.cdn_key?.trim());
}

/** Single entrypoint for timeline auto-expand behavior (easy to A/B later). */
function shouldExpandByDefault(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  run: CheckServiceRunRow,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  checkServiceRunsByWorkVersionId: Record<string, CheckServiceRunRow[]>,
): boolean {
  return false; // disable for now
  // const latestRunIdByKind = getLatestCheckRunIdByKind(checkServiceRunsByWorkVersionId);
  // return run.id === latestRunIdByKind[run.kind];
}

/** Build section entries and sort by date descending (most recent first). */
function getSortedSectionEntries(
  workId: string,
  version: WorkVersionForDetailsClient,
  submissionVersionsToShow: SubmissionVersionRow[],
  activitiesForVersion: WorkActivityRow[],
  relationsForVersion: WorkRelationTimelineRow[],
  checkRunsForVersion: CheckServiceRunRow[],
  registeredTimelineItems: RegisteredExtensionTimelineItem[],
  extensionTimelineDescriptors: ExtensionTimelineItemDescriptor[],
): TimelineEntry[] {
  const extensionEntries = buildExtensionTimelineEntriesForWorkVersion(
    workId,
    {
      id: version.id,
      work_id: workId,
      date_created: version.date_created,
      date_modified: version.date_modified,
      draft: version.draft,
      metadata: version.metadata,
    },
    registeredTimelineItems,
    extensionTimelineDescriptors,
  ).map((entry) => ({
    kind: 'extension-timeline-item' as const,
    date: entry.date,
    key: entry.key,
    sortRank: entry.sortRank,
    extensionId: entry.extensionId,
    definition: entry.definition,
    props: entry.props,
  }));

  const entries: TimelineEntry[] = [
    // Only show the "Version created" row for finalized (non-draft) versions
    ...(version.draft
      ? []
      : [
          {
            kind: 'work-version' as const,
            date: version.date_created,
            key: `work-version-${version.id}`,
            version,
          },
        ]),
    // Web Version row: CDN-backed finalized versions (component hides itself if no job + not available)
    ...(shouldIncludeWebVersionEntry(version)
      ? [
          {
            kind: 'web-version' as const,
            date: version.date_modified || version.date_created,
            key: `web-version-${version.id}`,
            version,
          },
        ]
      : []),
    ...submissionVersionsToShow.map((sv) => {
      const isPublished = sv.status === 'PUBLISHED';
      const date = (isPublished ? sv.date_published : null) ?? sv.date_created;
      return {
        kind: 'submission' as const,
        date,
        key: `submission-${sv.id}`,
        submissionVersion: sv,
      };
    }),
    ...activitiesForVersion.map((a) => ({
      kind: 'activity' as const,
      date: a.date_created,
      key: `activity-${a.id}`,
      activity: a,
    })),
    ...relationsForVersion.map((relation) => ({
      kind: 'relation' as const,
      date: relation.date_created,
      key: `relation-${relation.id}`,
      relation,
    })),
    ...checkRunsForVersion.map((run) => ({
      kind: 'check-service-run' as const,
      date: run.date_created,
      key: `check-run-${run.id}`,
      run,
      version,
    })),
    ...extensionEntries,
  ];
  entries.sort(compareTimelineEntries);
  return entries;
}

type WorkVersionTimelineProps = {
  workId: string;
  versions: WorkVersionForDetailsClient[];
  /** Preview JWTs keyed by workVersionId for MyST web Open links. */
  webVersionPreviewSignatures: Record<string, string>;
  /** Show the Web Version row once the MyST site is ready (web-article-preview or generation). */
  canPreviewWebVersion: boolean;
  /** Show web conversion progress on the Web Version row (web-article-generation). */
  canGenerateWebVersion: boolean;
  /** Show Retry on a failed conversion: the flag plus a role that can update the work. */
  canRetryWebConversion: boolean;
  workflows: Record<string, Workflow>;
  /** Work owner display name; used for "Work version created by" */
  workOwnerName?: string | null;
  basePath: string;
  userScopes: string[];
  canDispatchChecks?: boolean;
  /** Show archiving and unarchiving in the timeline (`app:works:archive:feature`). */
  hasArchiveFeature?: boolean;
  linkedJobsByWorkVersionId: Promise<LinkedJobsByWorkVersionId>;
  /**
   * Activities for this work (already filtered to work). Shown per version by work_version_id;
   * work-level ones (no version) under the version that was latest when they happened.
   */
  activities: WorkActivityRow[];
  /**
   * Relations to other works, read from this work's end. Shown under the version recorded on the
   * edge for this work, or the version latest when the edge was made.
   */
  relations: WorkRelationTimelineRow[];
  /** Check service runs grouped by work_version_id (for timeline check items). */
  checkServiceRunsByWorkVersionId: Record<string, CheckServiceRunRow[]>;
  /** Resolved check services from extensions (run.kind maps to service.id). */
  checkServices: ClientExtensionCheckService[];
  /** Extension timeline item React definitions from enabled extensions (`routes: true`). */
  registeredTimelineItems: RegisteredExtensionTimelineItem[];
  /** Server-resolved extension timeline descriptors (visibility + payloads). */
  extensionTimelineDescriptors: ExtensionTimelineItemDescriptor[];
};

/**
 * Renders a stem timeline of work versions. Within each section, items are ordered
 * chronologically (most recent first): work version, submissions, and activities
 * are merged and sorted by date. Custom icons per submission/activity state could
 * be added later (e.g. different icons for published vs submitted).
 */
export function WorkVersionTimeline(props: WorkVersionTimelineProps) {
  return (
    <TimelineActivitiesVisibilityProvider>
      <WorkVersionTimelineInner {...props} />
    </TimelineActivitiesVisibilityProvider>
  );
}

function WorkVersionTimelineInner({
  workId,
  versions,
  webVersionPreviewSignatures,
  canPreviewWebVersion,
  canGenerateWebVersion,
  canRetryWebConversion,
  workOwnerName,
  basePath,
  userScopes,
  canDispatchChecks = false,
  hasArchiveFeature = false,
  linkedJobsByWorkVersionId,
  activities,
  relations,
  checkServiceRunsByWorkVersionId,
  checkServices,
  registeredTimelineItems,
  extensionTimelineDescriptors,
}: WorkVersionTimelineProps) {
  const { showActivities } = useTimelineActivitiesVisibility();
  const [searchParams] = useSearchParams();
  const includeDrafts = searchParams.get('drafts') === 'true';
  const canExport = userScopes.includes(scopes.app.works.export);
  const hasChecksFeature = userScopes.includes(scopes.app.works.checks.feature);
  const checkServiceById = Object.fromEntries(checkServices.map((s) => [s.id, s]));

  const versionNumberByVersionId = useMemo(
    () => buildWorkVersionNumberByIdMap(versions),
    [versions],
  );

  // Order sections by date_created descending (most recently created first)
  const versionsByCreated = useMemo(
    () => [...versions].sort(compareWorkVersionsByDateCreatedDesc),
    [versions],
  );

  const activitiesByVersionId = useMemo(
    () =>
      groupActivitiesByWorkVersion(
        hasArchiveFeature ? activities : activities.filter((a) => !isArchiveActivity(a)),
        versions,
      ),
    [activities, versions, hasArchiveFeature],
  );

  const relationsByVersionId = useMemo(
    () => groupRelationsByWorkVersion(relations, versions),
    [relations, versions],
  );

  // Show all versions; draft versions display only their activities (and submissions), not the "Version created" row
  return (
    <Timeline
      title="TIMELINE"
      titleClassName="text-sm font-medium uppercase tracking-wide"
      headerAction={<TimelineActivitiesToggle />}
    >
      {versionsByCreated.map((v) => {
        const submissionVersionsToShow = includeDrafts
          ? v.submissionVersions
          : v.submissionVersions.filter((sv) => !isUnfinishedVersionStatus(sv.status));
        const activitiesForVersion = activitiesByVersionId[v.id] ?? [];
        const checkRunsForVersion = checkServiceRunsByWorkVersionId[v.id] ?? [];
        const versionLabel = `v${versionNumberByVersionId[v.id] ?? 0}`;
        const label = (
          <span className="flex gap-2 items-center">
            <ui.TagChips tags={v.tags} titlePrefix="Work version tag" />
            <ui.VersionTagBadge tag={versionLabel} titlePrefix="Version" icon={GitBranch} />
            <span className="text-sm text-muted-foreground">
              {formatDate(v.date_created, 'MMM d, yyyy HH:mm')}
            </span>
          </span>
        );
        const sortedEntries = getSortedSectionEntries(
          workId,
          v,
          submissionVersionsToShow,
          activitiesForVersion,
          relationsByVersionId[v.id] ?? [],
          checkRunsForVersion,
          registeredTimelineItems,
          extensionTimelineDescriptors,
        );
        const visibleEntries = (
          showActivities ? sortedEntries : sortedEntries.filter((e) => e.kind !== 'activity')
        )
          .filter((e) => hasChecksFeature || e.kind !== 'check-service-run')
          .filter((e) => canPreviewWebVersion || e.kind !== 'web-version');

        if (visibleEntries.length === 0) return null;

        return (
          <TimelineSection key={v.id} label={label}>
            {visibleEntries.map((entry) => {
              if (entry.kind === 'work-version') {
                const { version } = entry;
                return (
                  <VersionCreatedTimelineItem
                    key={entry.key}
                    dateCreated={version.date_created}
                    dateModified={version.date_modified}
                    ownerName={workOwnerName}
                    metadata={version.metadata}
                    workVersionId={version.id}
                    basePath={basePath}
                    canExport={canExport}
                    linkedJobsByWorkVersionIdPromise={linkedJobsByWorkVersionId}
                  />
                );
              }
              if (entry.kind === 'web-version') {
                const { version } = entry;
                return (
                  <WebVersionCreatedTimelineItem
                    key={entry.key}
                    dateCreated={version.date_modified || version.date_created}
                    dateModified={version.date_modified}
                    workVersionId={version.id}
                    basePath={basePath}
                    previewSignature={webVersionPreviewSignatures[version.id]}
                    available={isWebVersionAvailable(version)}
                    showConversionJobs={canGenerateWebVersion}
                    canRetry={canRetryWebConversion}
                    linkedJobsByWorkVersionIdPromise={linkedJobsByWorkVersionId}
                  />
                );
              }
              if (entry.kind === 'submission') {
                return (
                  <SubmissionTimelineItem
                    key={entry.key}
                    submissionVersion={entry.submissionVersion}
                  />
                );
              }
              if (entry.kind === 'relation') {
                return <WorkRelationTimelineItem key={entry.key} relation={entry.relation} />;
              }
              if (entry.kind === 'check-service-run') {
                const service = checkServiceById[entry.run.kind] ?? null;
                return (
                  <CheckServiceRunTimelineItem
                    key={entry.key}
                    run={entry.run}
                    checkService={service}
                    basePath={basePath}
                    canDispatchChecks={canDispatchChecks}
                    defaultExpanded={shouldExpandByDefault(
                      entry.run,
                      checkServiceRunsByWorkVersionId,
                    )}
                  />
                );
              }
              if (entry.kind === 'extension-timeline-item') {
                return (
                  <ExtensionTimelineItemRenderer
                    key={entry.key}
                    definition={entry.definition}
                    props={entry.props}
                  />
                );
              }
              return <ActivityTimelineItem key={entry.key} activity={entry.activity} />;
            })}
          </TimelineSection>
        );
      })}
    </Timeline>
  );
}
