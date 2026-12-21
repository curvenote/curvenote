import { ClientFilterPanel, type ClientFilterPanelProps } from './client-filter-panel.js';

export type ClientFilterBarProps<T> = ClientFilterPanelProps<T>;

export function ClientFilterBar<T>(props: ClientFilterBarProps<T>) {
  return <ClientFilterPanel {...props} />;
}
