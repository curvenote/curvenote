import { ui } from '@curvenote/scms-core';

interface AnalyticsEventSearchProps {
  searchTerm: string;
  onSearchChange: (searchTerm: string) => void;
  placeholder?: string;
  className?: string;
}

export function AnalyticsEventSearch({
  searchTerm,
  onSearchChange,
  placeholder = 'Search events by name or description...',
  className,
}: AnalyticsEventSearchProps) {
  return (
    <ui.ClientQuerySearch
      searchTerm={searchTerm}
      onSearchChange={onSearchChange}
      placeholder={placeholder}
      className={className}
    />
  );
}
