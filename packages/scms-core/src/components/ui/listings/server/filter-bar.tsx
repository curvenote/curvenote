import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Chip } from '@curvenote/design/chip';
import {
  Filter,
  FilterCheckbox,
  FilterChips,
  FilterContent,
  FilterHeader,
  FilterSection,
  FilterSections,
  FilterTrigger,
} from '@curvenote/design/filter';
import type { FilterDefinition } from '../common/types.js';

export interface FilterBarProps<TQuery> {
  filters: FilterDefinition[];
  parseQuery: (qValue: string) => TQuery;
  buildQuery: (query: TQuery) => string;
  isFilterActive: (query: TQuery, key: string, value: any) => boolean;
  updateQuery: (query: TQuery, key: string, value: any) => TQuery;
  clearFilters: (query: TQuery) => TQuery;
  hasActiveFilters: (query: TQuery) => boolean;
  totalCount?: number;
  className?: string;
}

export function FilterBar<TQuery>({
  filters,
  parseQuery,
  buildQuery,
  isFilterActive,
  updateQuery,
  clearFilters,
  hasActiveFilters,
  totalCount,
  className = '',
}: FilterBarProps<TQuery>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentQuery, setCurrentQuery] = useState<TQuery>({} as TQuery);

  // Update current query when search params change
  useEffect(() => {
    const qValue = searchParams.get('q') || '';
    if (qValue) {
      try {
        const parsed = parseQuery(qValue);
        setCurrentQuery(parsed);
      } catch (error) {
        console.error('Error parsing query:', error);
        setCurrentQuery({} as TQuery);
      }
    } else {
      setCurrentQuery({} as TQuery);
    }
  }, [searchParams]);

  const handleUpdateQuery = (key: string, value: any) => {
    const newQuery = updateQuery(currentQuery, key, value);

    const newSearchParams = new URLSearchParams(searchParams);
    const queryString = buildQuery(newQuery);

    if (queryString) {
      newSearchParams.set('q', queryString);
    } else {
      newSearchParams.delete('q');
    }

    setSearchParams(newSearchParams);
  };

  const handleClearAllFilters = () => {
    const newQuery = clearFilters(currentQuery);

    const newSearchParams = new URLSearchParams(searchParams);
    const queryString = buildQuery(newQuery);

    if (queryString) {
      newSearchParams.set('q', queryString);
    } else {
      newSearchParams.delete('q');
    }

    setSearchParams(newSearchParams);
  };

  const active = filters.filter((filter) => isFilterActive(currentQuery, filter.key, filter.value));

  return (
    <Filter>
      <FilterTrigger count={active.length} className={className} />
      <FilterContent>
        <FilterHeader
          onClearAll={handleClearAllFilters}
          canClear={hasActiveFilters(currentQuery)}
        />
        <FilterChips>
          {active.map((filter) => (
            <Chip
              key={`${filter.key}-${filter.value}`}
              onRemove={() => handleUpdateQuery(filter.key, filter.value)}
            >
              {filter.label}
            </Chip>
          ))}
        </FilterChips>
        <FilterSections>
          <FilterSection
            title="Show"
            summary={totalCount !== undefined ? `${totalCount} in all` : undefined}
            defaultOpen
          >
            {filters.map((filter) => (
              <FilterCheckbox
                key={`${filter.key}-${filter.value}`}
                checked={isFilterActive(currentQuery, filter.key, filter.value)}
                onCheckedChange={() => handleUpdateQuery(filter.key, filter.value)}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate">{filter.label}</span>
                  {filter.count !== undefined ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {filter.count}
                    </span>
                  ) : null}
                </span>
              </FilterCheckbox>
            ))}
          </FilterSection>
        </FilterSections>
      </FilterContent>
    </Filter>
  );
}
