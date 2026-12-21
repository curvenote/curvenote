import type * as React from 'react';
import { useListingSearchParams } from './useListingSearchParams.js';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '../../../../utils/cn.js';
import { Button } from '../../button.js';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../menu.js';
import { TableHead } from '@curvenote/design/table';
import { setListingParam } from './listingUrlParams.js';

export type SortDirection = 'asc' | 'desc';

export type SortableTableHeadProps = Omit<
  React.ComponentProps<typeof TableHead>,
  'onSelect' | 'align'
> & {
  label: React.ReactNode;
  /** How the table is sorted by this column, or nothing when it is sorted by another. */
  direction?: SortDirection;
  onSort: (direction: SortDirection) => void;
  ascLabel?: string;
  descLabel?: string;
  align?: 'start' | 'end';
};

/** A column's header that opens its menu: sort ascending or descending, then anything passed in. */
export function SortableTableHead({
  label,
  direction,
  onSort,
  ascLabel = 'Sort A to Z',
  descLabel = 'Sort Z to A',
  align = 'start',
  className,
  children,
  ...props
}: SortableTableHeadProps) {
  const SortIcon = !direction ? ArrowUpDown : direction === 'desc' ? ArrowDown : ArrowUp;
  return (
    <TableHead
      className={className}
      aria-sort={direction ? (direction === 'desc' ? 'descending' : 'ascending') : undefined}
      {...props}
    >
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="xs"
            className={cn(
              '-mx-2 font-medium text-muted-foreground data-[state=open]:bg-hover',
              direction && 'text-foreground',
              align === 'end' && 'flex-row-reverse',
            )}
          >
            {label}
            <SortIcon className={cn(!direction && 'opacity-50')} />
          </Button>
        </MenuTrigger>
        <MenuContent align={align} className="w-56">
          <MenuItem onSelect={() => onSort('asc')}>
            <ArrowUp /> {ascLabel}
          </MenuItem>
          <MenuItem onSelect={() => onSort('desc')}>
            <ArrowDown /> {descLabel}
          </MenuItem>
          {children}
        </MenuContent>
      </Menu>
    </TableHead>
  );
}

export type ListingSortableHeadProps = Omit<SortableTableHeadProps, 'direction' | 'onSort'> & {
  /** The listing's sort ids for this column, ascending and descending. */
  sorts: { asc: string; desc: string };
  /** The sort the listing uses when the URL has none. Choosing it removes the param. */
  defaultValue: string;
  paramKey?: string;
};

/** A `SortableTableHead` that reads and writes a listing's `sort` URL param. */
export function ListingSortableHead({
  sorts,
  defaultValue,
  paramKey = 'sort',
  ...props
}: ListingSortableHeadProps) {
  const [searchParams, setSearchParams] = useListingSearchParams();
  const current = searchParams.get(paramKey) ?? defaultValue;
  const direction = current === sorts.asc ? 'asc' : current === sorts.desc ? 'desc' : undefined;
  return (
    <SortableTableHead
      {...props}
      direction={direction}
      onSort={(next) => {
        const id = sorts[next];
        setSearchParams(
          (prev) => setListingParam(prev, paramKey, id === defaultValue ? undefined : id),
          { replace: false, preventScrollReset: true },
        );
      }}
    />
  );
}
