import { useSearchParams } from 'react-router';
import {
  clearListingFilters,
  hasActiveListingFilters,
  type ListingFilters,
} from './listingUrlParams.js';

type ListingFiltersState = { active: boolean; searchTerm: string; clear: () => void };

export function useListingFilters(filters: ListingFilters): ListingFiltersState {
  const [searchParams, setSearchParams] = useSearchParams();
  return {
    active: hasActiveListingFilters(searchParams, filters),
    searchTerm: searchParams.get('q') ?? '',
    clear: () =>
      setSearchParams((prev) => clearListingFilters(prev, filters), { preventScrollReset: true }),
  };
}
