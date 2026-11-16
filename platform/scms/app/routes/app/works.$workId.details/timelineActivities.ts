type VersionForActivities = { id: string; date_created: string };
type ActivityForVersions = {
  work_version_id: string | null;
  date_created: string;
  activity_type: string;
};

/** No version on purpose. Other activities can lose theirs, e.g. when a draft version is deleted. */
const WORK_LEVEL_ACTIVITY_TYPES = new Set(['WORK_ARCHIVED', 'WORK_UNARCHIVED']);

/** Archiving and unarchiving, hidden from users without the archive feature. */
export function isArchiveActivity(activity: { activity_type: string }) {
  return WORK_LEVEL_ACTIVITY_TYPES.has(activity.activity_type);
}

/**
 * Group a work's activities by the version section they show under. An activity recorded on a
 * version goes under it; a work-level one (no version, e.g. archiving) goes under the version
 * that was latest when it happened, or the first version if it predates them all. Any other
 * activity with no version is left out.
 */
export function groupActivitiesByWorkVersion<A extends ActivityForVersions>(
  activities: A[],
  versions: VersionForActivities[],
): Record<string, A[]> {
  const oldestFirst = [...versions].sort(
    (a, b) => Date.parse(a.date_created) - Date.parse(b.date_created),
  );
  const grouped: Record<string, A[]> = {};
  for (const activity of activities) {
    let versionId = activity.work_version_id;
    if (!versionId) {
      if (!WORK_LEVEL_ACTIVITY_TYPES.has(activity.activity_type)) continue;
      const at = Date.parse(activity.date_created);
      const current = oldestFirst.filter((v) => Date.parse(v.date_created) <= at).pop();
      versionId = (current ?? oldestFirst[0])?.id ?? null;
    }
    if (!versionId) continue;
    (grouped[versionId] ??= []).push(activity);
  }
  return grouped;
}
