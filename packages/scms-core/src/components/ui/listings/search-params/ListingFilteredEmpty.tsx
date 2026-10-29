import { SearchX } from 'lucide-react';
import { Button } from '../../button.js';
import type { ListingFilters } from './listingUrlParams.js';
import { useListingFilters } from './useListingFilters.js';

type ListingFilteredEmptyProps = { noun: string; filters: ListingFilters };

export function ListingFilteredEmpty({ noun, filters }: ListingFilteredEmptyProps) {
  const { searchTerm, clear } = useListingFilters(filters);
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <SearchX className="size-10 text-muted-foreground/60" aria-hidden />
      <div className="flex flex-col gap-1">
        <p className="font-medium text-foreground">
          {searchTerm
            ? `No ${noun} match “${searchTerm}”.`
            : `No ${noun} match the current filters.`}
        </p>
        <p className="text-sm text-muted-foreground">
          Try a different search or remove some filters.
        </p>
      </div>
      <Button type="button" size="sm" variant="outline" onClick={clear}>
        Clear filters
      </Button>
    </div>
  );
}
