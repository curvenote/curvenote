import { useMemo } from 'react';
import { ClientFilterPanel, type ClientFilterPanelProps } from './client-filter-panel.js';

export interface ClientFilterBarWithAdvancedProps<T> extends ClientFilterPanelProps<T> {
  basicFilterKeys?: string[];
  advancedFilterKeys?: string[];
}

/** The same Filter as `ClientFilterBar`, with the basic filters listed before the advanced ones. */
export function ClientFilterBarWithAdvanced<T>({
  filters,
  basicFilterKeys,
  advancedFilterKeys,
  ...props
}: ClientFilterBarWithAdvancedProps<T>) {
  const ordered = useMemo(() => {
    const isAdvanced = (key: string) =>
      Boolean(advancedFilterKeys?.includes(key)) && !basicFilterKeys?.includes(key);
    return [
      ...filters.filter((filter) => !isAdvanced(filter.key)),
      ...filters.filter((filter) => isAdvanced(filter.key)),
    ];
  }, [filters, basicFilterKeys, advancedFilterKeys]);
  return <ClientFilterPanel filters={ordered} {...props} />;
}
