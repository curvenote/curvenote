import { useListingSearchParams } from './useListingSearchParams.js';
import { ArrowDownWideNarrow, Check, ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '../../../../utils/cn.js';
import { Button } from '../../button.js';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '../../menu.js';
import { setListingParam } from './listingUrlParams.js';

/** `icon` shows beside the label in the menu, and on the button while the sort is chosen. */
export type ListingSortOption = { id: string; label: string; icon?: LucideIcon };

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
  const [searchParams, setSearchParams] = useListingSearchParams();
  const current = listingSortValue(searchParams, options, defaultValue, paramKey);
  const selected = options.find((option) => option.id === current);
  const label = selected?.label ?? current;
  const TriggerIcon = selected?.icon ?? ArrowDownWideNarrow;

  const select = (id: string) =>
    setSearchParams(
      (prev) => setListingParam(prev, paramKey, id === defaultValue ? undefined : id),
      { replace: false, preventScrollReset: true },
    );

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="outline"
          className={cn('gap-1.5 font-normal whitespace-nowrap', className)}
          aria-label={`Sort by: ${label}`}
        >
          <TriggerIcon className="size-3.5" />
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
            {option.icon ? (
              <option.icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
            <span className="flex-1">{option.label}</span>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
