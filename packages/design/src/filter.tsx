import * as React from 'react';
import { ChevronDownIcon, ListFilterIcon, SearchIcon } from 'lucide-react';
import { cn } from './lib/utils.js';
import { Badge } from './generated/ui/badge.js';
import { Button } from './generated/ui/button.js';
import { Checkbox } from './generated/ui/checkbox.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './generated/ui/collapsible.js';
import { Popover, PopoverContent, PopoverTrigger } from './generated/ui/popover.js';
import { RadioGroupItem } from './generated/ui/radio-group.js';
import { InputGroup, InputGroupAddon, InputGroupInput } from './generated/ui/input-group.js';

/*
 * The Filter: one button at the end of a table's
 * search bar, the same height, that opens every filter for the table in one panel. The panel has
 * a search across every option, the filters that are on as chips (Chip), the view (Grouped or
 * Sorted), and a section per group of options: checkboxes when any number can be on, radios when
 * one can.
 *
 *   <Filter>
 *     <FilterTrigger count={3} />
 *     <FilterContent>
 *       <FilterHeader onClearAll={clear} />
 *       <ToggleGroup …>Grouped · Sorted</ToggleGroup>
 *       <FilterChips>{chips}</FilterChips>
 *       <FilterSection title="Submitters" summary="2" defaultOpen>
 *         <FilterCheckbox checked={…} onCheckedChange={…}>Sam Rivera</FilterCheckbox>
 *       </FilterSection>
 *     </FilterContent>
 *   </Filter>
 */

const Filter = Popover;

/** The button: the filter icon, "Filter", and how many filters are on, when any are. */
function FilterTrigger({
  count = 0,
  className,
  children = 'Filter',
  ...props
}: React.ComponentProps<typeof Button> & { count?: number }) {
  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        data-slot="filter-trigger"
        className={cn('shrink-0', className)}
        aria-label={count ? `Filter, ${count} on` : undefined}
        {...props}
      >
        <ListFilterIcon data-icon="inline-start" />
        {children}
        {count > 0 && (
          <Badge variant="secondary" className="tabular-nums">
            {count}
          </Badge>
        )}
      </Button>
    </PopoverTrigger>
  );
}

/** The panel, always opening under the button's end: 320px, its parts 12px apart. */
function FilterContent({
  className,
  align = 'end',
  ...props
}: React.ComponentProps<typeof PopoverContent>) {
  return (
    <PopoverContent
      data-slot="filter-content"
      // Always under the button, never flipped above it: with too little room it scrolls.
      side="bottom"
      avoidCollisions={false}
      align={align}
      className={cn(
        // Taller than the room below the button, it scrolls inside itself.
        'flex max-h-(--radix-popover-content-available-height) w-80 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-2',
        className,
      )}
      {...props}
    />
  );
}

/** "Filters", and Clear all, which takes every filter off (dimmed while none is on). */
function FilterHeader({
  title = 'Filters',
  onClearAll,
  canClear = true,
  className,
}: {
  title?: React.ReactNode;
  onClearAll?: () => void;
  canClear?: boolean;
  className?: string;
}) {
  return (
    <div data-slot="filter-header" className={cn('flex items-center gap-2', className)}>
      <p className="flex-1 text-sm font-medium">{title}</p>
      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          disabled={!canClear}
          className="text-xs font-medium text-link outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
        >
          Clear all
        </button>
      )}
    </div>
  );
}

/** The filters that are on, as chips that wrap. Nothing when none are. */
function FilterChips({ className, children, ...props }: React.ComponentProps<'div'>) {
  if (!React.Children.toArray(children).length) return null;
  return (
    <div data-slot="filter-chips" className={cn('flex flex-wrap gap-1.5', className)} {...props}>
      {children}
    </div>
  );
}

/** Search across every section's options: the sections narrow to what matches as you type. */
function FilterSearch({
  className,
  placeholder = 'Search filters',
  ...props
}: React.ComponentProps<typeof InputGroupInput>) {
  return (
    <InputGroup data-slot="filter-search" className={cn('h-7', className)}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput placeholder={placeholder} aria-label={placeholder} {...props} />
    </InputGroup>
  );
}

/** The sections, one under another; "No filters match" when a search leaves none. */
function FilterSections({
  className,
  children,
  empty = 'No filters match.',
  ...props
}: React.ComponentProps<'div'> & { empty?: React.ReactNode }) {
  const any = React.Children.toArray(children).length > 0;
  return (
    <div data-slot="filter-sections" className={cn('flex flex-col', className)} {...props}>
      {any ? children : <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}

/**
 * One group of options: its name, a summary of what's on (a count, or the one choice), and a
 * chevron; opening it shows the options. A line divides it from the next, with room above each.
 */
function FilterSection({
  title,
  summary,
  defaultOpen,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Collapsible>, 'title'> & {
  title: React.ReactNode;
  summary?: React.ReactNode;
}) {
  return (
    <Collapsible
      data-slot="filter-section"
      defaultOpen={defaultOpen}
      className={cn('group/filter-section border-b last:border-b-0', className)}
      {...props}
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 pt-3.5 pb-2.5 text-start text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="flex-1">{title}</span>
        {summary ? (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{summary}</span>
        ) : null}
        <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[state=open]/filter-section:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 pb-3.5">{children}</CollapsibleContent>
    </Collapsible>
  );
}

/** An option that can be on with others: a checkbox and its label. */
function FilterCheckbox({ className, children, ...props }: React.ComponentProps<typeof Checkbox>) {
  return (
    <label
      data-slot="filter-checkbox"
      className={cn('flex cursor-pointer items-center gap-2 text-sm', className)}
    >
      <Checkbox {...props} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </label>
  );
}

/** One of a section's choices, where only one can be on: inside a RadioGroup. */
function FilterRadio({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupItem>) {
  return (
    <label
      data-slot="filter-radio"
      className={cn('flex cursor-pointer items-center gap-2 text-sm', className)}
    >
      <RadioGroupItem {...props} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </label>
  );
}

export {
  Filter,
  FilterTrigger,
  FilterContent,
  FilterHeader,
  FilterChips,
  FilterSearch,
  FilterSections,
  FilterSection,
  FilterCheckbox,
  FilterRadio,
};
