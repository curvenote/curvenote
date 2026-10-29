import { ui } from '@curvenote/scms-core';
import {
  LISTING_STATUS_DEFAULT_IDS,
  LISTING_STATUS_OPTIONS,
  LISTING_STATUS_PRESETS,
} from './listingParams.js';

interface SubmissionsStatusFilterProps {
  className?: string;
}

/**
 * Status multi-select chip.
 *
 * Filters by the *newest* SubmissionVersion's status — matching what the
 * listing card displays. The chip is always rendered, even on sites where
 * only one status is in active use, so the toolbar layout stays predictable.
 *
 * Starts on `LISTING_STATUS_DEFAULT_IDS` (the loader applies the same default)
 * and reads `<Status>` for a single status and `<First status> +N` for several;
 * `LISTING_STATUS_PRESETS` are shortcuts in the popover, marked when the
 * selection equals one.
 *
 * Renders with `searchable={false}` because the curated set is small (six
 * options) and fits in the popover without needing a type-to-filter input.
 *
 * Backed today by a correlated subquery in `buildListingRawSqlWhere` (forces
 * the raw SQL path). The denormalisation slice will introduce
 * `Submission.active_status`, after which the predicate moves to
 * `buildListingPrismaWhere` and the fast path takes over — no change here.
 */
export function SubmissionsStatusFilter({ className }: SubmissionsStatusFilterProps) {
  return (
    <ui.ListingMultiSelectChip
      paramKey="statuses"
      label="Status"
      allLabel="All"
      presets={LISTING_STATUS_PRESETS}
      defaultValue={LISTING_STATUS_DEFAULT_IDS}
      searchable={false}
      options={[...LISTING_STATUS_OPTIONS]}
      className={className}
    />
  );
}
