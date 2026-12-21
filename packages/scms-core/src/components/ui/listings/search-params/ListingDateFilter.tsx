import { useEffect, useState } from 'react';
import { useListingSearchParams } from './useListingSearchParams.js';
import { Calendar as CalendarIcon, ChevronDown, X } from 'lucide-react';
import { isSameDay } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { cn } from '../../../../utils/cn.js';
import { hyphenatedFromDate, hyphenatedToDate } from '../../../../utils/date.js';
import { Button } from '../../button.js';
import { Calendar } from '@curvenote/design/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@curvenote/design/popover';
import type { CalendarBounds } from '../../calendar-bounds.js';
import {
  LISTING_DATE_PRESETS,
  LISTING_DATE_PRESET_LABEL,
  computeDatePresetRange,
  matchPresetForRange,
  setListingDateParams,
  type ListingDateParams,
  type ListingDatePresetId,
} from './listingUrlParams.js';

type ListingDateFilterMode = ListingDatePresetId | 'no_date';

export type ListingNoDateOption = {
  label: string;
  triggerLabel: string;
  paramKey: string;
  description: React.ReactNode;
};

type ListingDateFilterProps = {
  label: string;
  calendarBounds: CalendarBounds;
  noDateOption?: ListingNoDateOption;
  className?: string;
};

function rangeFromUrl(from: string | undefined, to: string | undefined): DateRange | undefined {
  if (!from) return undefined;
  return { from: hyphenatedToDate(from), to: to ? hyphenatedToDate(to) : undefined };
}

/**
 * Date filter chip. Encodes a range selection as
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` so a "Past week" link sent today still
 * shows the same window when opened tomorrow (server resolves presets to
 * concrete dates at click time).
 *
 * The popover offers range presets (Anytime, Today, Past week/month/year,
 * Custom range). With `noDateOption`, it also offers a "no date" mode below a
 * divider that writes `?<paramKey>=1`. Range and no-date modes are mutually
 * exclusive: switching one on clears the other.
 */
export function ListingDateFilter({
  label,
  calendarBounds,
  noDateOption,
  className,
}: ListingDateFilterProps) {
  const [searchParams, setSearchParams] = useListingSearchParams();
  const from = searchParams.get('from') ?? undefined;
  const to = searchParams.get('to') ?? undefined;
  const noDate = noDateOption ? searchParams.get(noDateOption.paramKey) === '1' : false;
  const [open, setOpen] = useState(false);
  /** In-popover range while the user is picking; URL syncs on complete range or popover close. */
  const [draftRange, setDraftRange] = useState<DateRange | undefined>(undefined);
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => new Date());

  const rangeMode = matchPresetForRange(from, to);
  const activeMode: ListingDateFilterMode = noDate ? 'no_date' : rangeMode;
  const hasSelection = Boolean(from || to || noDate);

  useEffect(() => {
    if (!open) return;
    const committed = rangeFromUrl(from, to);
    setDraftRange(committed);
    setVisibleMonth(committed?.from ?? new Date());
  }, [open, from, to]);

  /**
   * Writes a coherent date-mode state in one go. Range and no-date modes are
   * mutually exclusive — passing `next.noDate === true` always clears
   * `from` / `to`, and any non-empty range clears the no-date param.
   */
  const applyDateMode = (next: ListingDateParams) => {
    setSearchParams((prev) => setListingDateParams(prev, next, noDateOption?.paramKey), {
      replace: false,
      preventScrollReset: true,
    });
  };

  const handleModeClick = (preset: ListingDateFilterMode) => {
    if (preset === 'anytime') {
      applyDateMode({});
      setOpen(false);
      return;
    }
    if (preset === 'custom') {
      setDraftRange(undefined);
      setVisibleMonth(new Date());
      return;
    }
    if (preset === 'no_date') {
      applyDateMode({ noDate: true });
      setOpen(false);
      return;
    }
    const range = computeDatePresetRange(preset);
    applyDateMode(range);
    setOpen(false);
  };

  const applyDraftRange = (range: DateRange) => {
    const fromIso = hyphenatedFromDate(range.from!);
    const toIso = range.to ? hyphenatedFromDate(range.to) : fromIso;
    applyDateMode({ from: fromIso, to: toIso });
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && draftRange?.from && !draftRange.to) {
      applyDraftRange(draftRange);
    }
    setOpen(nextOpen);
  };

  const handleCalendarSelect = (range: DateRange | undefined) => {
    if (!range || (!range.from && !range.to)) {
      setDraftRange(undefined);
      applyDateMode({});
      return;
    }
    const next = nextDraftRange(draftRange, range);
    setDraftRange(next);
    if (next.from && next.to) {
      applyDraftRange(next);
      setOpen(false);
    }
  };

  const handleClear = () => {
    applyDateMode({});
  };

  const triggerLabel =
    noDateOption && noDate ? noDateOption.triggerLabel : formatRangeLabel(rangeMode, from, to);

  // The calendar pane is only meaningful in range mode — hide it in no-date
  // mode so the popover doesn't suggest a range is in play.
  const showCalendar = activeMode !== 'no_date';

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'gap-1.5 whitespace-nowrap font-normal',
            hasSelection &&
              'border-primary/40 bg-primary/5 dark:border-primary/40 dark:bg-primary/10',
            className,
          )}
          aria-label={`${label}: ${triggerLabel}`}
        >
          <CalendarIcon className="size-3.5" aria-hidden />
          <span>
            {label}: <span className="font-medium">{triggerLabel}</span>
          </span>
          {hasSelection ? (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label.toLowerCase()} date filter`}
              className="-mr-1 ml-0.5 inline-flex size-4 items-center justify-center rounded-sm hover:bg-hover"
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
      <PopoverContent align="start" className="p-0 w-auto">
        <div className="flex flex-col sm:flex-row">
          <div className="flex shrink-0 flex-col gap-0.5 border-b border-border p-2 sm:w-44 sm:border-r sm:border-b-0">
            {LISTING_DATE_PRESETS.map((preset) => (
              <ModeButton
                key={preset.id}
                label={preset.label}
                active={preset.id === activeMode}
                onClick={() => handleModeClick(preset.id)}
              />
            ))}
            {noDateOption ? (
              <>
                <div className="my-1 border-t border-border" aria-hidden />
                <ModeButton
                  label={noDateOption.label}
                  active={activeMode === 'no_date'}
                  onClick={() => handleModeClick('no_date')}
                />
              </>
            ) : null}
          </div>
          {showCalendar ? (
            <Calendar
              mode="range"
              captionLayout="dropdown"
              {...calendarBounds}
              selected={draftRange}
              onSelect={handleCalendarSelect}
              numberOfMonths={2}
              month={visibleMonth}
              onMonthChange={setVisibleMonth}
              autoFocus
            />
          ) : (
            <div className="flex items-center px-4 py-6 max-w-xs text-xs text-muted-foreground">
              {noDateOption?.description}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type ModeButtonProps = { label: string; active: boolean; onClick: () => void };

function ModeButton({ label, active, onClick }: ModeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-sm px-2 py-1.5 text-left text-sm transition-colors',
        active
          ? 'bg-primary/10 font-medium text-primary'
          : 'hover:bg-accent hover:text-accent-foreground',
      )}
    >
      {label}
    </button>
  );
}

/* ---------- formatting helpers ---------- */

export function formatRangeLabel(
  mode: ListingDatePresetId,
  from: string | undefined,
  to: string | undefined,
): string {
  if (mode !== 'custom') return LISTING_DATE_PRESET_LABEL[mode];
  if (from && to && from === to) return formatShortDate(from);
  if (from && to) return `${formatShortDate(from)} – ${formatShortDate(to)}`;
  if (from) return `From ${formatShortDate(from)}`;
  if (to) return `Until ${formatShortDate(to)}`;
  return 'Anytime';
}

function formatShortDate(iso: string): string {
  // ISO date string (yyyy-mm-dd). Build a local-time Date so the formatter
  // doesn't shift across timezones.
  const date = hyphenatedToDate(iso);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: '2-digit',
  });
}

/**
 * The range to keep after a click in the calendar. react-day-picker 9 makes the first click of an
 * empty range a one-day range (from and to on the same day); keep only its start, so the next click
 * picks the end. Clicking the start day again still gives a one-day range.
 */
export function nextDraftRange(previous: DateRange | undefined, range: DateRange): DateRange {
  if (!previous?.from && range.from && range.to && isSameDay(range.from, range.to)) {
    return { from: range.from, to: undefined };
  }
  return range;
}
