import { useEffect, useMemo, useState } from 'react';
import { RadioGroup } from '@curvenote/design/radio-group';
import { Chip } from '@curvenote/design/chip';
import {
  Filter,
  FilterCheckbox,
  FilterChips,
  FilterContent,
  FilterHeader,
  FilterRadio,
  FilterSearch,
  FilterSection,
  FilterSections,
  FilterTrigger,
} from '@curvenote/design/filter';
import type { FilterDefinition } from '../common/types.js';
import {
  applyFilterToggle,
  applyGroupValue,
  createAllFiltersState,
  getFilterCountKey,
  isFilterActive,
} from '../common/filter-utils.js';

const ALL_VALUE = '__all';

export interface ClientFilterPanelProps<T> {
  items: T[] | Promise<T[]>;
  filters: FilterDefinition[];
  activeFilters: Record<string, any>;
  setActiveFilters: (filters: Record<string, any>) => void;
  className?: string;
  customCountFunction?: (items: T[], filter: FilterDefinition) => number | undefined;
}

type Section = { groupKey: string | null; title: string; filters: FilterDefinition[] };

function groupTitle(groupKey: string): string {
  return groupKey
    .replace(/[-_]/g, ' ')
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function itemMatches(item: unknown, filter: FilterDefinition): boolean {
  const itemValue = (item as any)[filter.key];
  if (typeof filter.value === 'boolean') {
    return !!itemValue === filter.value || String(itemValue) === String(filter.value);
  }
  if (typeof filter.value === 'string' && typeof itemValue === 'string') {
    return itemValue.toLowerCase() === filter.value.toLowerCase();
  }
  return itemValue === filter.value;
}

function useResolvedItems<T>(items: T[] | Promise<T[]>): T[] {
  const [resolved, setResolved] = useState<T[]>(Array.isArray(items) ? items : []);
  useEffect(() => {
    if (Array.isArray(items)) {
      setResolved(items);
    } else if (items instanceof Promise) {
      items.then(setResolved);
    }
  }, [items]);
  return resolved;
}

/** Ungrouped filters first, in one "Show" section, then a section per group in name order. */
function buildSections(filters: FilterDefinition[]): Section[] {
  const ungrouped = filters.filter((filter) => !filter.groupKey);
  const groups = new Map<string, FilterDefinition[]>();
  for (const filter of filters) {
    if (filter.groupKey) {
      groups.set(filter.groupKey, [...(groups.get(filter.groupKey) ?? []), filter]);
    }
  }
  const sections: Section[] = [];
  if (ungrouped.length) {
    sections.push({ groupKey: null, title: 'Show', filters: ungrouped });
  }
  [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([groupKey, groupFilters]) => {
      sections.push({ groupKey, title: groupTitle(groupKey), filters: groupFilters });
    });
  return sections;
}

/**
 * Every filter of a client-side listing in the library's one Filter: checkboxes for filters that
 * can be on together, radios for a group where one can, chips for those that are on.
 */
export function ClientFilterPanel<T>({
  items,
  filters,
  activeFilters,
  setActiveFilters,
  className,
  customCountFunction,
}: ClientFilterPanelProps<T>) {
  const resolvedItems = useResolvedItems(items);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const filter of filters) {
      const custom = customCountFunction?.(resolvedItems, filter);
      result[getFilterCountKey(filter)] =
        custom ?? resolvedItems.filter((item) => itemMatches(item, filter)).length;
    }
    return result;
  }, [resolvedItems, filters, customCountFunction]);

  const sections = useMemo(() => buildSections(filters), [filters]);
  const active = filters.filter((filter) => isFilterActive(activeFilters, filter));
  const matches = (filter: FilterDefinition) => !q || filter.label.toLowerCase().includes(q);

  const label = (filter: FilterDefinition) => {
    const count = counts[getFilterCountKey(filter)] ?? filter.count;
    return (
      <span className="flex items-center justify-between gap-2">
        <span className="truncate">{filter.label}</span>
        {count !== undefined ? (
          <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
        ) : null}
      </span>
    );
  };

  return (
    <Filter onOpenChange={(open) => !open && setQuery('')}>
      <FilterTrigger count={active.length} className={className} />
      <FilterContent>
        <FilterHeader
          onClearAll={() => setActiveFilters(createAllFiltersState())}
          canClear={active.length > 0}
        />
        <FilterSearch value={query} onChange={(event) => setQuery(event.target.value)} />
        <FilterChips>
          {active.map((filter) => (
            <Chip
              key={getFilterCountKey(filter)}
              onRemove={() => setActiveFilters(applyFilterToggle(activeFilters, filter))}
            >
              {filter.label}
            </Chip>
          ))}
        </FilterChips>
        <FilterSections>
          {sections.map((section, index) => {
            const shown = section.filters.filter(matches);
            if (searching && !shown.length) {
              return null;
            }
            const on = section.filters.filter((filter) => isFilterActive(activeFilters, filter));
            const openProps = searching ? { open: true } : { defaultOpen: index === 0 };
            if (section.groupKey === null) {
              return (
                <FilterSection
                  key={`show-${searching}`}
                  title={section.title}
                  summary={on.length || undefined}
                  {...openProps}
                >
                  {shown.map((filter) => (
                    <FilterCheckbox
                      key={getFilterCountKey(filter)}
                      checked={isFilterActive(activeFilters, filter)}
                      onCheckedChange={() =>
                        setActiveFilters(applyFilterToggle(activeFilters, filter))
                      }
                    >
                      {label(filter)}
                    </FilterCheckbox>
                  ))}
                </FilterSection>
              );
            }
            const groupKey = section.groupKey;
            const selected = on[0];
            return (
              <FilterSection
                key={`${groupKey}-${searching}`}
                title={section.title}
                summary={selected?.label}
                {...openProps}
              >
                <RadioGroup
                  value={selected ? String(selected.value) : ALL_VALUE}
                  onValueChange={(value) => {
                    const filter = section.filters.find((f) => String(f.value) === value);
                    setActiveFilters(applyGroupValue(activeFilters, groupKey, filter?.value));
                  }}
                  className="gap-2"
                >
                  {!searching && <FilterRadio value={ALL_VALUE}>All</FilterRadio>}
                  {shown.map((filter) => (
                    <FilterRadio key={getFilterCountKey(filter)} value={String(filter.value)}>
                      {label(filter)}
                    </FilterRadio>
                  ))}
                </RadioGroup>
              </FilterSection>
            );
          })}
        </FilterSections>
      </FilterContent>
    </Filter>
  );
}
