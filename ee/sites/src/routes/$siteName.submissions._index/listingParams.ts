/**
 * Site submissions listing state: sorts, status options and presets, the parsed
 * query shape and the filter keys "Clear filters" wipes. The generic URL helpers
 * and date presets live in `ui` (`@curvenote/scms-core`).
 */

import type { ui } from '@curvenote/scms-core';

/* -----------------------------------------------------------------------------
 * Sort
 * -------------------------------------------------------------------------- */

export const LISTING_SORTS = ['recent_published', 'recent_created', 'recent_activity'] as const;

export type ListingSort = (typeof LISTING_SORTS)[number];

export const LISTING_SORT_DEFAULT: ListingSort = 'recent_published';

/**
 * Sorts that need denormalised Submission columns and ship in the follow-up
 * "denormalisation" slice. Rendered as disabled MenuItems in the sort menu;
 * the where/orderBy builders throw if they ever receive one of these so a
 * UI regression fails loudly rather than silently.
 *
 *  - `recent_activity`  → Submission.last_activity_at
 */
export const LISTING_SORTS_AWAITING_DENORMALISATION = new Set<ListingSort>(['recent_activity']);

export const LISTING_SORT_LABEL: Record<ListingSort, string> = {
  recent_published: 'Most recently published',
  recent_created: 'Most recently created',
  recent_activity: 'Most recent activity',
};

export const SUBMISSIONS_PAGING: ui.ListingPaging = {
  options: [15, 30, 50, 100],
  defaultPerPage: 15,
};

/* -----------------------------------------------------------------------------
 * Status options
 *
 * Filter applies to the status of the version the card shows (see
 * `LISTING_CARD_STATUSES` in `@curvenote/scms-server`). The card never shows a
 * DRAFT or INCOMPLETE version, so those are not offered.
 *
 * The set is intentionally narrow: the stable states that reviewers most
 * often slice the list by. Transitional states (PUBLISHING, UNPUBLISHING) and
 * the workflow-specific IN_REVIEW state are deliberately omitted — they can be
 * re-introduced if user feedback shows demand for filtering by them. Note that
 * UNPUBLISHED (the terminal state reached after an unpublish job completes) is
 * offered rather than UNPUBLISHING (the transient in-progress status during the
 * job). RETRACTED is offered so it can sit in the "Inactive" preset below.
 *
 * The options are surfaced unconditionally — even on sites where only one
 * status is in active use — so the toolbar stays predictable across sites.
 * -------------------------------------------------------------------------- */

export const LISTING_STATUS_OPTIONS: readonly ui.MultiSelectChipOption[] = [
  { id: 'PENDING', name: 'Pending' },
  { id: 'APPROVED', name: 'Approved' },
  { id: 'PUBLISHED', name: 'Published' },
  { id: 'UNPUBLISHED', name: 'Unpublished' },
  { id: 'RETRACTED', name: 'Retracted' },
  { id: 'REJECTED', name: 'Rejected' },
];

export const LISTING_STATUS_IDS: ReadonlySet<string> = new Set(
  LISTING_STATUS_OPTIONS.map((option) => option.id),
);

const ACTIVE_STATUS_IDS = ['PENDING', 'PUBLISHED'] as const;

/**
 * Named status selections, offered as shortcuts in the status chip's popover,
 * which marks one when the selection is exactly its set. The trigger still
 * names the selected statuses. APPROVED is in neither set: it is still
 * selectable on its own.
 */
export const LISTING_STATUS_PRESETS: readonly ui.MultiSelectChipPreset[] = [
  { label: 'Active', ids: ACTIVE_STATUS_IDS },
  { label: 'Inactive', ids: ['UNPUBLISHED', 'RETRACTED', 'REJECTED'] },
];

/**
 * Statuses selected when the URL has no `statuses` param. The status chip
 * rewrites the URL to state them (history replace), and the loader applies
 * them to the first request, so the first paint is already filtered.
 * `?statuses=` (present but empty) means "All".
 */
export const LISTING_STATUS_DEFAULT_IDS: readonly string[] = ACTIVE_STATUS_IDS;

/* -----------------------------------------------------------------------------
 * Parsed query shape
 *
 * Kept as an explicit interface (rather than `z.infer<typeof ListingQuerySchema>`)
 * so this file stays free of the zod dependency and stays usable from any
 * client component. The route loader's schema infers a type that satisfies
 * this interface.
 * -------------------------------------------------------------------------- */

export interface ListingQuery {
  page: number;
  perPage: number;
  q?: string;
  sort: ListingSort;
  kindIds: string[];
  collectionIds: string[];
  tagIds: string[];
  statuses: string[];
  from?: string;
  to?: string;
  /**
   * When true, the listing returns only submissions whose `date_published`
   * is NULL. Mutually exclusive with `from` / `to` — when this flag is set,
   * any range is ignored. Encoded in the URL as `?unpublishedOnly=1`.
   */
  unpublishedOnly: boolean;
}

/* -----------------------------------------------------------------------------
 * Filters
 * -------------------------------------------------------------------------- */

/** What "Clear filters" wipes (sort is kept); `statuses` has a default, so clearing states "All". */
export const SUBMISSION_LISTING_FILTERS: ui.ListingFilters = {
  keys: ['q', 'kindIds', 'collectionIds', 'tagIds', 'statuses', 'from', 'to', 'unpublishedOnly'],
  defaults: { statuses: LISTING_STATUS_DEFAULT_IDS },
};
