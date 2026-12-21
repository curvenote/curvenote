import { cn } from '../../../../utils/index.js';
import { SearchField } from '../common/search-field.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export interface ClientQuerySearchProps<T> {
  searchTerm: string;
  filteredCount?: number;
  onSearchChange: (term: string) => void;
  placeholder?: string;
  resultLabel?: string;
  className?: string;
}

export function ClientQuerySearch<T>({
  searchTerm,
  filteredCount,
  onSearchChange,
  placeholder = 'Search...',
  resultLabel = 'item',
  className = '',
}: ClientQuerySearchProps<T>) {
  return (
    <div className={cn('flex flex-1 flex-col gap-2', className)}>
      <SearchField value={searchTerm} onValueChange={onSearchChange} placeholder={placeholder} />
      {searchTerm && filteredCount !== undefined && (
        <p className="text-sm text-muted-foreground">
          Showing results for "{searchTerm}" • {filteredCount} {resultLabel}
          {filteredCount !== 1 ? 's' : ''} found
        </p>
      )}
    </div>
  );
}
