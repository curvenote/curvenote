import type { ComboBoxOption } from './combobox.js';

export type AsyncSearchState = {
  loading: boolean;
  options: ComboBoxOption[];
  error: string | null;
  query: string;
};

type DebouncedSearchOptions = {
  minSearchLength: number;
  wait: number;
  onChange: (patch: Partial<AsyncSearchState>) => void;
};

export function createDebouncedSearch(
  onSearch: (query: string) => Promise<ComboBoxOption[]>,
  { minSearchLength, wait, onChange }: DebouncedSearchOptions,
): (query: string) => void {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  return (query: string) => {
    clearTimeout(timeout);
    const id = ++latest;
    if (query.length < minSearchLength) {
      onChange({ loading: false, options: [], error: null, query });
      return;
    }
    onChange({ loading: true, error: null });
    timeout = setTimeout(async () => {
      try {
        const results = await onSearch(query);
        if (id === latest) {
          onChange({ loading: false, options: Array.isArray(results) ? results : [], query });
        }
      } catch (err) {
        console.error('Search failed:', err);
        if (id === latest) {
          onChange({
            loading: false,
            options: [],
            error: err instanceof Error ? err.message : 'Search failed. Please try again.',
            query,
          });
        }
      }
    }, wait);
  };
}
