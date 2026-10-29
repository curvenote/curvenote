import { useSearchParams } from 'react-router';
import { ArrowDownWideNarrow, Check, ChevronDown } from 'lucide-react';
import { cn } from '../../../../utils/cn.js';
import { Button } from '../../button.js';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '../../menu.js';
import { setListingParam } from './listingUrlParams.js';

export type ListingSortOption = { id: string; label: string };

type ListingSortMenuProps = {
  options: readonly ListingSortOption[];
  /** The sort the listing uses when the URL has none. Choosing it removes the param. */
  defaultValue: string;
  paramKey?: string;
  className?: string;
};

/** The selected sort id: the URL's when it is one of `options`, else `defaultValue`. */
export function listingSortValue(
  searchParams: URLSearchParams,
  options: readonly ListingSortOption[],
  defaultValue: string,
  paramKey = 'sort',
): string {
  const raw = searchParams.get(paramKey);
  return options.some((option) => option.id === raw) ? (raw as string) : defaultValue;
}

/**
 * Dropdown that drives a listing's `sort` URL param. The default sort is left
 * out of the URL, and changing the sort goes back to page 1. The route parses
 * the same param with `listingSortSchema`.
 */
export function ListingSortMenu({
  options,
  defaultValue,
  paramKey = 'sort',
  className,
}: ListingSortMenuProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const current = listingSortValue(searchParams, options, defaultValue, paramKey);
  const label = options.find((option) => option.id === current)?.label ?? current;

  const select = (id: string) =>
    setSearchParams(
      (prev) => setListingParam(prev, paramKey, id === defaultValue ? undefined : id),
      { replace: false, preventScrollReset: true },
    );

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="action"
          size="sm"
          className={cn('gap-1.5 font-normal whitespace-nowrap', className)}
          aria-label={`Sort by: ${label}`}
        >
          <ArrowDownWideNarrow className="size-3.5" />
          <span>
            Sort: <span className="font-medium">{label}</span>
          </span>
          <ChevronDown className="size-3.5 opacity-60" />
        </Button>
      </MenuTrigger>
      <MenuContent align="end" className="w-56">
        <MenuLabel>Sort by</MenuLabel>
        <MenuSeparator />
        {options.map((option) => (
          <MenuItem
            key={option.id}
            onSelect={() => select(option.id)}
            className="flex items-center gap-2"
          >
            <Check
              className={cn(
                'size-3.5 shrink-0',
                option.id === current ? 'opacity-100' : 'opacity-0',
              )}
              aria-hidden
            />
            <span className="flex-1">{option.label}</span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
