import type { ListingFilters } from './listingUrlParams.js';
import { useListingFilters } from './useListingFilters.js';

type ListingResultsSummaryProps = { total: number; filters: ListingFilters };

export function ListingResultsSummary({ total, filters }: ListingResultsSummaryProps) {
  const { active, searchTerm, clear } = useListingFilters(filters);
  if (!active) {
    return null;
  }
  return (
    <div className="flex items-center justify-between gap-2 border-t border-gray-200 px-3 py-1.5 text-xs text-muted-foreground dark:border-gray-700">
      <p>{formatResultsSummary(total, searchTerm)}</p>
      <button type="button" onClick={clear} className="font-medium text-primary hover:underline">
        Clear filters
      </button>
    </div>
  );
}

function formatResultsSummary(total: number, searchTerm: string): string {
  const noun = total === 1 ? 'result' : 'results';
  if (searchTerm) {
    return `${total.toLocaleString()} ${noun} matching “${searchTerm}”`;
  }
  return `${total.toLocaleString()} ${noun} matching current filters`;
}
