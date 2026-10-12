import { ListingMultiSelectChip } from './ListingMultiSelectChip.js';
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
 * and reads `<preset>` when the selection equals one of
 * `LISTING_STATUS_PRESETS`, `(1) <Status>` for a single status, `(N) Selected`
 * for any other combination.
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
    <ListingMultiSelectChip
      paramKey="statuses"
      label="Status"
      allLabel="All"
      showCount
      presets={LISTING_STATUS_PRESETS}
      defaultValue={LISTING_STATUS_DEFAULT_IDS}
      searchable={false}
      options={[...LISTING_STATUS_OPTIONS]}
      className={className}
    />
  );
}
