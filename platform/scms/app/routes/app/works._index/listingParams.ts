import type { ui } from '@curvenote/scms-core';
import type { WorkRole } from '@curvenote/scms-db';
import { CalendarArrowDown, CalendarArrowUp, ClockArrowDown, ClockArrowUp } from 'lucide-react';

/** Page sizes My Works offers; the same as the submissions listing. */
export const MY_WORKS_PAGING: ui.ListingPaging = {
  options: [15, 30, 50, 100],
  defaultPerPage: 15,
};

export const MY_WORKS_SORT_IDS = [
  'recent_created',
  'oldest_created',
  'recent_modified',
  'oldest_modified',
] as const;
export const MY_WORKS_SORT_DEFAULT = 'recent_created';

/** The list's order, by created or modified date, either way round. */
export const MY_WORKS_SORTS: ui.ListingSortOption[] = [
  { id: 'recent_created', label: 'Created: newest first', icon: CalendarArrowDown },
  { id: 'oldest_created', label: 'Created: oldest first', icon: CalendarArrowUp },
  { id: 'recent_modified', label: 'Modified: newest first', icon: ClockArrowDown },
  { id: 'oldest_modified', label: 'Modified: oldest first', icon: ClockArrowUp },
];

/** The roles My Works filters on, in the order the Role filter lists them. */
export const MY_WORKS_ROLE_IDS = [
  'OWNER',
  'CONTRIBUTOR',
  'VIEWER',
] as const satisfies readonly WorkRole[];

export function isMyWorksRole(id: string): id is (typeof MY_WORKS_ROLE_IDS)[number] {
  return (MY_WORKS_ROLE_IDS as readonly string[]).includes(id);
}

/**
 * URL params that narrow My Works: `q` (title, authors or DOI), `sites` (CSV of site names) and
 * `roles` (CSV of the user's highest role on the work, from `MY_WORKS_ROLE_IDS`).
 */
export const MY_WORKS_LISTING_FILTERS: ui.ListingFilters = {
  keys: ['q', 'sites', 'roles'],
};
