type VersionForActivities = { id: string; date_created: string };
type ActivityForVersions = {
  work_version_id: string | null;
  date_created: string;
  activity_type: string;
};
type RelationForVersions = { workVersionId: string | null; date_created: string };

/** No version on purpose. Other activities can lose theirs, e.g. when a draft version is deleted. */
const WORK_LEVEL_ACTIVITY_TYPES = new Set(['WORK_ARCHIVED', 'WORK_UNARCHIVED']);

/** Archiving and unarchiving, hidden from users without the archive feature. */
export function isArchiveActivity(activity: { activity_type: string }) {
  return WORK_LEVEL_ACTIVITY_TYPES.has(activity.activity_type);
}

function oldestFirst(versions: VersionForActivities[]) {
  return [...versions].sort((a, b) => Date.parse(a.date_created) - Date.parse(b.date_created));
}

/** The version that was latest at `date`, or the first version if `date` predates them all. */
function versionIdAt(sortedOldestFirst: VersionForActivities[], date: string): string | null {
  const at = Date.parse(date);
  const current = sortedOldestFirst.filter((v) => Date.parse(v.date_created) <= at).pop();
  return (current ?? sortedOldestFirst[0])?.id ?? null;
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
  const sorted = oldestFirst(versions);
  const grouped: Record<string, A[]> = {};
  for (const activity of activities) {
    let versionId = activity.work_version_id;
    if (!versionId) {
      if (!WORK_LEVEL_ACTIVITY_TYPES.has(activity.activity_type)) continue;
      versionId = versionIdAt(sorted, activity.date_created);
    }
    if (!versionId) continue;
    (grouped[versionId] ??= []).push(activity);
  }
  return grouped;
}

/**
 * Group a work's relations by version section: under the version recorded on the edge for this
 * work, or, when none was recorded or it has since been deleted, under the version that was latest
 * when the edge was made.
 */
export function groupRelationsByWorkVersion<R extends RelationForVersions>(
  relations: R[],
  versions: VersionForActivities[],
): Record<string, R[]> {
  const sorted = oldestFirst(versions);
  const known = new Set(versions.map((v) => v.id));
  const grouped: Record<string, R[]> = {};
  for (const relation of relations) {
    const versionId =
      relation.workVersionId && known.has(relation.workVersionId)
        ? relation.workVersionId
        : versionIdAt(sorted, relation.date_created);
    if (!versionId) continue;
    (grouped[versionId] ??= []).push(relation);
  }
  return grouped;
}
