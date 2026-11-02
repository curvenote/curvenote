/**
 * Statuses of a submission version its author hasn't finished: only the author sees it, and
 * editors' lists, search and the publish API skip it. The `is_listed` trigger repeats this list
 * in SQL (migration `20261022120000_list_submissions_with_a_finished_version`).
 */
export const UNFINISHED_VERSION_STATUSES = ['DRAFT', 'INCOMPLETE'];

export function isUnfinishedVersionStatus(status: string): boolean {
  return UNFINISHED_VERSION_STATUSES.includes(status);
}
