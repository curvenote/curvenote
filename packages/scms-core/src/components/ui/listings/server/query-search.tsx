import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { cn } from '../../../../utils/cn.js';
import { SearchField } from '../common/search-field.js';

// Debounce hook
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

// Generic Query Search Component
export interface QuerySearchProps<TQuery> {
  searchTerm?: string;
  resultCount: number;
  placeholder?: string;
  resultLabel?: string;
  debounceMs?: number;
  parseQuery: (qValue: string) => TQuery;
  buildQuery: (query: TQuery) => string;
  updateQuerySearch: (query: TQuery, searchTerm: string | undefined) => TQuery;
  className?: string;
}

export function QuerySearch<TQuery>({
  searchTerm,
  resultCount,
  placeholder = 'Search...',
  resultLabel = 'item',
  debounceMs = 300,
  parseQuery,
  buildQuery,
  updateQuerySearch,
  className = '',
}: QuerySearchProps<TQuery>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchTerm || '');
  const debouncedSearch = useDebounce(searchInput, debounceMs);

  const getCurrentQuery = (): TQuery => {
    const qValue = searchParams.get('q') || '';
    if (qValue) {
      return parseQuery(qValue);
    }
    return {} as TQuery;
  };

  const updateQuery = (newQuery: TQuery) => {
    const newSearchParams = new URLSearchParams(searchParams);
    const queryString = buildQuery(newQuery);

    if (queryString) {
      newSearchParams.set('q', queryString);
    } else {
      newSearchParams.delete('q');
    }

    setSearchParams(newSearchParams);
  };

  // Update URL when debounced search changes
  useEffect(() => {
    // Normalize values: treat undefined and empty string as the same
    const normalizedSearchTerm = searchTerm?.trim() || undefined;
    const normalizedDebouncedSearch = debouncedSearch.trim() || undefined;

    if (normalizedDebouncedSearch !== normalizedSearchTerm) {
      const currentQuery = getCurrentQuery();
      const newQuery = updateQuerySearch(currentQuery, normalizedDebouncedSearch);
      updateQuery(newQuery);
    }
  }, [debouncedSearch, searchTerm]);

  const clearSearch = useCallback(() => {
    setSearchInput('');
    const currentQuery = getCurrentQuery();
    const newQuery = updateQuerySearch(currentQuery, undefined);
    updateQuery(newQuery);
  }, []);

  return (
    <div className={cn('flex flex-1 flex-col gap-2', className)}>
      <SearchField
        value={searchInput}
        onValueChange={setSearchInput}
        onClear={clearSearch}
        placeholder={placeholder}
      />
      {searchTerm && (
        <p className="text-sm text-muted-foreground">
          Showing results for "{searchTerm}" • {resultCount} {resultLabel}
          {resultCount !== 1 ? 's' : ''} found
        </p>
      )}
    </div>
  );
}
