import { ui } from '@curvenote/scms-core';

interface UserClientSearchProps {
  searchTerm: string;
  onSearchChange: (searchTerm: string) => void;
  placeholder?: string;
  className?: string;
}

export function UserClientSearch({
  searchTerm,
  onSearchChange,
  placeholder = 'Search users by name, email, username, or provider...',
  className,
}: UserClientSearchProps) {
  return (
    <ui.ClientQuerySearch
      searchTerm={searchTerm}
      onSearchChange={onSearchChange}
      placeholder={placeholder}
      className={className}
    />
  );
}
