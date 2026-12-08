import type { Workflow, CheckServiceRunRow } from '@curvenote/scms-core';
import { isCheckServiceRunSupersededByRetry } from '@curvenote/scms-core';
import { compareTimelineEntries } from '../works.$workId.details/timelineEntrySort';

export type SubmissionActivity = {
  id: string;
  date_created: string;
  date_modified: string;
  activity_type: string;
  status: string | null;
  submission_version_id: string | null;
  work_version_id: string | null;
  activity_by: { display_name: string | null } | null;
  data: unknown;
};

export type SubmissionTimelineEntry =
  | { kind: 'activity'; date: string; activity: SubmissionActivity }
  | { kind: 'check-service-run'; date: string; run: CheckServiceRunRow };

export function isCancelledTransition(activity: SubmissionActivity): boolean {
  return (
    (activity.data as { transition_cancelled?: unknown } | null)?.transition_cancelled === true
  );
}

type TimelineSubmissionVersion = { id: string; date_created: string; work_version_id: string };

function findSectionId(
  activity: SubmissionActivity,
  visibleIds: Set<string>,
  idByWorkVersionId: Map<string, string>,
): string | undefined {
  if (activity.submission_version_id) {
    return visibleIds.has(activity.submission_version_id)
      ? activity.submission_version_id
      : undefined;
  }
  return activity.work_version_id ? idByWorkVersionId.get(activity.work_version_id) : undefined;
}

export function getSubmissionTimelineSections<V extends TimelineSubmissionVersion>({
  submissionVersions,
  activities,
  checkRunsByWorkVersionId,
}: {
  submissionVersions: V[];
  activities: SubmissionActivity[];
  checkRunsByWorkVersionId: Record<string, CheckServiceRunRow[]>;
}): { submissionVersion: V; entries: SubmissionTimelineEntry[] }[] {
  const newestFirst = [...submissionVersions].sort((a, b) =>
    a.date_created > b.date_created ? -1 : a.date_created < b.date_created ? 1 : 0,
  );
  const visibleIds = new Set(newestFirst.map((version) => version.id));
  const oldestIdByWorkVersionId = new Map(
    newestFirst.map((version) => [version.work_version_id, version.id]),
  );
  const activitiesById = new Map<string, SubmissionActivity[]>();
  for (const activity of activities.filter((row) => !isCancelledTransition(row))) {
    const sectionId = findSectionId(activity, visibleIds, oldestIdByWorkVersionId);
    if (!sectionId) continue;
    activitiesById.set(sectionId, [...(activitiesById.get(sectionId) ?? []), activity]);
  }

  return newestFirst.map((submissionVersion) => {
    const ownsRuns =
      oldestIdByWorkVersionId.get(submissionVersion.work_version_id) === submissionVersion.id;
    const runs = ownsRuns
      ? (checkRunsByWorkVersionId[submissionVersion.work_version_id] ?? [])
      : [];
    const entries: SubmissionTimelineEntry[] = [
      ...(activitiesById.get(submissionVersion.id) ?? []).map((activity) => ({
        kind: 'activity' as const,
        date: activity.date_created,
        activity,
      })),
      ...runs
        .filter((run) => !isCheckServiceRunSupersededByRetry(run))
        .map((run) => ({ kind: 'check-service-run' as const, date: run.date_created, run })),
    ];
    return { submissionVersion, entries: entries.sort(compareTimelineEntries) };
  });
}

export function getSubmissionActivityMessage({
  activity,
  workflow,
  siteTitle,
}: {
  activity: SubmissionActivity;
  workflow: Workflow;
  siteTitle: string;
}): string {
  if (activity.activity_type === 'SUBMISSION_VERSION_STATUS_CHANGE') {
    const status = activity.status;
    return status
      ? `Status changed to ${workflow.states[status]?.label ?? status}`
      : 'Status changed';
  }
  const by = activity.activity_by?.display_name?.trim();
  return by ? `Submitted to ${siteTitle} by ${by}` : `Submitted to ${siteTitle}`;
}

type StatusChange = { note: string | null; date: string };

export function getLatestStatusChange(
  activities: SubmissionActivity[],
  { submissionVersionId, status }: { submissionVersionId: string; status: string },
): StatusChange | null {
  const [latest] = activities
    .filter(
      (activity) =>
        activity.submission_version_id === submissionVersionId &&
        activity.status === status &&
        !isCancelledTransition(activity),
    )
    .sort((a, b) => b.date_created.localeCompare(a.date_created));
  if (!latest) {
    return null;
  }
  return { note: getSubmissionActivityNote(latest), date: latest.date_created };
}

export function getSubmissionActivityNote(activity: SubmissionActivity): string | null {
  if (activity.activity_type !== 'SUBMISSION_VERSION_STATUS_CHANGE') {
    return null;
  }
  const note = (activity.data as { note?: unknown } | null)?.note;
  if (typeof note !== 'string' || note === '') {
    return null;
  }
  return note;
}
