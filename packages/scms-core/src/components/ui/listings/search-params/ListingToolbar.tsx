import type { ListingFilters } from './listingUrlParams.js';
import { ListingResultsSummary } from './ListingResultsSummary.js';

type ListingToolbarProps = {
  /** Rows matching the current filters, for the results summary. */
  total: number;
  filters: ListingFilters;
  /** A search field on its own full-width row above the other controls. */
  search?: React.ReactNode;
  /** The listing's controls: search, filter chips, date filter, sort. */
  children: React.ReactNode;
};

/**
 * The bordered bar above a URL-backed listing: an optional full-width search
 * row, its other controls in one wrapping row, and the results summary with "Clear filters" under them while a filter
 * is active.
 */
export function ListingToolbar({ total, filters, search, children }: ListingToolbarProps) {
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      {search ? (
        <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700">
          {search}
        </div>
      ) : null}
      <div className="flex min-h-11 flex-wrap items-center gap-2 px-3 py-2">{children}</div>
      <ListingResultsSummary total={total} filters={filters} />
    </div>
  );
}
