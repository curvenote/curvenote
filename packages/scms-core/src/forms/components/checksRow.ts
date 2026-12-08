import type { ChecksRow } from '../checks.js';

export const AUTHOR_ROWS = new Set([
  'authors-exist',
  'authors-have-affiliations',
  'authors-corresponding',
  'authors-have-orcid',
]);

export const ROW_COLUMNS = 'sm:grid sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4 sm:items-start';

export type CheckStatus = 'Passed' | 'Recommended' | 'Missing';

export function checkStatus(row: ChecksRow): CheckStatus {
  if (row.issues.length === 0) {
    return 'Passed';
  }
  if (row.optional) {
    return 'Recommended';
  }
  return 'Missing';
}

export function rowHelps(row: ChecksRow): string[] {
  return [...new Set(row.issues.flatMap(({ help }) => (help ? [help] : [])))];
}

export function rowFindings(row: ChecksRow): string[] {
  if (row.issues.length > 0) {
    return row.issues.map(({ message }) => message);
  }
  if (row.value) {
    return [row.value];
  }
  return [];
}
