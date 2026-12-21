import { ui } from '@curvenote/scms-core';

interface SystemUserClientSearchProps {
  searchTerm: string;
  onSearchChange: (searchTerm: string) => void;
}

export function SystemUserClientSearch({
  searchTerm,
  onSearchChange,
}: SystemUserClientSearchProps) {
  return (
    <ui.ClientQuerySearch
      searchTerm={searchTerm}
      onSearchChange={onSearchChange}
      placeholder="Search users by name, email, or username..."
    />
  );
}
