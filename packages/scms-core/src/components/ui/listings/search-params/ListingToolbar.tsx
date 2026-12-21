import { cn } from '../../../../utils/cn.js';
import type { ListingFilters } from './listingUrlParams.js';
import { ListingResultsSummary } from './ListingResultsSummary.js';

type ListingToolbarProps = {
  /** Rows matching the current filters, for the results summary. */
  total: number;
  filters: ListingFilters;
  /** The search bar, at the start of the row. */
  search?: React.ReactNode;
  /** The controls at the end of the search bar: the `ListingFilter`, a sort menu. */
  children?: React.ReactNode;
  className?: string;
};

/**
 * The bar above a URL-backed listing: the search, then the Filter and any other controls at its
 * end, the same height, and the results summary with "Clear filters" under them while a filter is
 * active.
 */
export function ListingToolbar({
  total,
  filters,
  search,
  children,
  className,
}: ListingToolbarProps) {
  return (
    <div className={cn('overflow-hidden rounded-lg border bg-card', className)}>
      <div className="flex flex-wrap items-center gap-2 p-3">
        {search}
        {children}
      </div>
      <ListingResultsSummary total={total} filters={filters} />
    </div>
  );
}
