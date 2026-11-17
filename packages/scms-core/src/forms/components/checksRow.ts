import type { ChecksRow } from '../checks.js';

export const AUTHOR_ROWS = new Set([
  'authors-exist',
  'authors-have-affiliations',
  'authors-corresponding',
]);

export const ROW_COLUMNS = 'sm:grid sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4 sm:items-start';

export function rowHelps(row: ChecksRow): string[] {
  return [...new Set(row.issues.flatMap(({ help }) => (help ? [help] : [])))];
}
