import { useSearchParams } from 'react-router';
import { useListingSearchParams } from './useListingSearchParams.js';
import {
  clearListingFilters,
  hasActiveListingFilters,
  type ListingFilters,
} from './listingUrlParams.js';

type ListingFiltersState = { active: boolean; searchTerm: string; clear: () => void };

/**
 * What the loaded list was filtered by, for empty states and result counts shown with its rows;
 * `clear` builds on the latest params, like the controls.
 */
export function useListingFilters(filters: ListingFilters): ListingFiltersState {
  const [searchParams] = useSearchParams();
  const [, setSearchParams] = useListingSearchParams();
  return {
    active: hasActiveListingFilters(searchParams, filters),
    searchTerm: searchParams.get('q') ?? '',
    clear: () =>
      setSearchParams((prev) => clearListingFilters(prev, filters), { preventScrollReset: true }),
  };
}
