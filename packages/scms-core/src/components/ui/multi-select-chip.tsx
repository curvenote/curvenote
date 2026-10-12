import { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { Button } from './button.js';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from './command.js';
import { Popover, PopoverContent, PopoverTrigger } from './popover.js';
import {
  findMatchingPreset,
  formatMultiSelectChipSummary,
  multiSelectChipEmptyCopy,
  selectionAfterPresetClick,
  type MultiSelectChipOption,
  type MultiSelectChipPreset,
} from './multi-select-chip.utils.js';

export type { MultiSelectChipOption, MultiSelectChipPreset };

export interface MultiSelectChipProps {
  /** Short label shown in the chip ("Kind", "Status", ...). */
  label: string;
  options: MultiSelectChipOption[];
  /** Selected option ids. The chip is controlled: it never stores the selection itself. */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  /**
   * Named selections. Each is listed in the popover as a row you can select
   * (it replaces the selection; selecting it again clears), and when `value` is
   * exactly a preset's ids the trigger shows its label (e.g. `Active`).
   */
  presets?: readonly MultiSelectChipPreset[];
  /**
   * Count-first trigger text: `(1) Pending`, `(3) Selected`, or a preset's label (`Active`).
   * Defaults to `false`, which gives `Kind: Foo` / `Kind: 3`.
   */
  showCount?: boolean;
  /**
   * Value shown when nothing is selected (e.g. `"All"`). When set, the trigger
   * reads `{label}: {allLabel}` and an option to clear is offered.
   */
  allLabel?: string;
  /**
   * Whether to render the type-to-filter input inside the popover.
   * Defaults to `true`; pass `false` for small, closed taxonomies.
   */
  searchable?: boolean;
  /** Search placeholder shown inside the popover (only when `searchable`). */
  searchPlaceholder?: string;
  /** Empty-state copy when no options match the search query (only when `searchable`). */
  noResultsLabel?: string;
  /** Copy when `options` is empty (distinct from `noResultsLabel`). */
  emptyCatalogLabel?: string;
  className?: string;
}

/**
 * Popover + Command multi-select rendered as a filter chip.
 *
 * Controlled and storage-agnostic: bind `value`/`onChange` to React state, a
 * form, or URL search params. Defaults belong to whoever owns that state —
 * initialise it with the default selection.
 */
export function MultiSelectChip({
  label,
  options,
  value,
  onChange,
  presets,
  showCount = false,
  allLabel,
  searchable = true,
  searchPlaceholder = 'Search...',
  noResultsLabel = 'No matches.',
  emptyCatalogLabel,
  className,
}: MultiSelectChipProps) {
  const [open, setOpen] = useState(false);
  const selectedSet = new Set(value);

  const handleToggle = (id: string) => {
    onChange(selectedSet.has(id) ? value.filter((v) => v !== id) : [...value, id]);
  };
  const handleClear = () => onChange([]);
  const handlePreset = (preset: MultiSelectChipPreset) =>
    onChange(selectionAfterPresetClick(value, preset));
  const nameById = new Map(options.map((option) => [option.id, option.name]));

  const summary = formatMultiSelectChipSummary({
    label,
    options,
    selectedIds: value,
    presets,
    allLabel,
    showCount,
  });
  const hasSelection = value.length > 0;
  const emptyCopy = multiSelectChipEmptyCopy({
    optionsLength: options.length,
    noResultsLabel,
    emptyCatalogLabel,
  });
  const showSearch = searchable && options.length > 0;
  const ariaLabel =
    summary.kind === 'label-only'
      ? summary.text
      : summary.kind === 'label-value'
        ? `${summary.prefix}: ${summary.value}`
        : `${label}: ${summary.text}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="action"
          size="sm"
          className={cn(
            'gap-1.5 whitespace-nowrap font-normal',
            hasSelection &&
              'border-primary/40 bg-primary/5 dark:border-primary/40 dark:bg-primary/10',
            className,
          )}
          aria-label={ariaLabel}
        >
          {summary.kind === 'label-only' ? (
            <span>{summary.text}</span>
          ) : summary.kind === 'counted' ? (
            <span className="font-medium">{summary.text}</span>
          ) : (
            <span>
              {summary.prefix}: <span className="font-medium">{summary.value}</span>
            </span>
          )}
          {hasSelection ? (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label.toLowerCase()} filter`}
              className="-mr-1 ml-0.5 inline-flex size-4 items-center justify-center rounded-sm hover:bg-stone-200 dark:hover:bg-stone-700"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleClear();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.stopPropagation();
                  handleClear();
                }
              }}
            >
              <X className="size-3" />
            </span>
          ) : (
            <ChevronDown className="size-3.5 opacity-60" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          {showSearch ? <CommandInput placeholder={searchPlaceholder} boxed /> : null}
          <CommandList>
            {showSearch || options.length === 0 ? <CommandEmpty>{emptyCopy}</CommandEmpty> : null}
            <CommandGroup>
              {allLabel ? (
                <CommandItem value={`${allLabel} all`} onSelect={handleClear}>
                  <Check
                    className={cn('size-3.5 shrink-0', !hasSelection ? 'opacity-100' : 'opacity-0')}
                    aria-hidden
                  />
                  <span className="flex-1 truncate">{allLabel}</span>
                </CommandItem>
              ) : null}
              {presets?.map((preset) => {
                const isSelected = findMatchingPreset(value, [preset]) !== undefined;
                const members = preset.ids.map((id) => nameById.get(id) ?? id).join(', ');
                return (
                  <CommandItem
                    key={`preset:${preset.label}`}
                    value={`${preset.label} ${members}`}
                    onSelect={() => handlePreset(preset)}
                  >
                    <Check
                      className={cn('size-3.5 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                      aria-hidden
                    />
                    <span className="shrink-0 font-medium">{preset.label}</span>
                    <span className="flex-1 truncate text-xs text-muted-foreground">{members}</span>
                  </CommandItem>
                );
              })}
              {presets?.length ? <CommandSeparator className="my-1" /> : null}
              {options.map((option) => {
                const isSelected = selectedSet.has(option.id);
                return (
                  <CommandItem
                    key={option.id}
                    value={`${option.name} ${option.id}`}
                    onSelect={() => handleToggle(option.id)}
                  >
                    <Check
                      className={cn('size-3.5 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                      aria-hidden
                    />
                    <span className="flex-1 truncate">{option.name}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
