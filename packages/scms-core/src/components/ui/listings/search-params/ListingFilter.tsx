import { useEffect, useState } from 'react';
import { useListingNavigationPending, useListingSearchParams } from './useListingSearchParams.js';
import type { DateRange } from 'react-day-picker';
import { hyphenatedFromDate, hyphenatedToDate } from '../../../../utils/date.js';
import { Button } from '../../button.js';
import { Calendar } from '@curvenote/design/calendar';
import type { CalendarBounds } from '../../calendar-bounds.js';
import { RadioGroup } from '@curvenote/design/radio-group';
import { Chip } from '@curvenote/design/chip';
import {
  Filter,
  FilterCheckbox,
  FilterChips,
  FilterContent,
  FilterHeader,
  FilterRadio,
  FilterSearch,
  FilterSection,
  FilterSections,
  FilterTrigger,
} from '@curvenote/design/filter';
import {
  findMatchingPreset,
  selectionAfterPresetClick,
  type MultiSelectChipOption,
  type MultiSelectChipPreset,
} from '../../multi-select-chip.utils.js';
import { formatRangeLabel, nextDraftRange, type ListingNoDateOption } from './ListingDateFilter.js';
import {
  LISTING_DATE_PRESETS,
  clearListingFilters,
  computeDatePresetRange,
  matchPresetForRange,
  parseListingCsv,
  setListingCsvParam,
  setListingDateParams,
  type ListingDatePresetId,
  type ListingDateParams,
} from './listingUrlParams.js';

/** One section of options any number of which can be on, kept in a CSV param. */
export type ListingFilterGroup = {
  paramKey: string;
  title: string;
  options: readonly MultiSelectChipOption[];
  /** Named selections, offered above the options. */
  presets?: readonly MultiSelectChipPreset[];
  /**
   * Ids selected when the URL has no `paramKey` param. The URL is rewritten to state them, and
   * clearing writes an empty param so "All" is not mistaken for the default. The loader must
   * apply the same default.
   */
  defaultValue?: readonly string[];
};

/** The date section: a range in `from` / `to`, or "no date" in its own param. */
export type ListingFilterDate = {
  title: string;
  calendarBounds: CalendarBounds;
  noDateOption?: ListingNoDateOption;
};

/** A choice of how the listing is shown, such as grouped or sorted: radios above the groups. */
export type ListingFilterView = {
  title: string;
  options: readonly { id: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
};

type ListingFilterProps = {
  groups: readonly ListingFilterGroup[];
  date?: ListingFilterDate;
  view?: ListingFilterView;
  className?: string;
};

type DateMode = ListingDatePresetId | 'no_date';

const toggle = (list: readonly string[], id: string) =>
  list.includes(id) ? list.filter((value) => value !== id) : [...list, id];

/**
 * Every filter of a URL-backed listing in the library's one Filter, at the end of the search bar:
 * a section of checkboxes per group, the date as one choice, and chips for what is on. Each change
 * goes through the listing URL helpers, so `page` goes back to 1.
 */
export function ListingFilter({ groups, date, view, className }: ListingFilterProps) {
  const [searchParams, setSearchParams] = useListingSearchParams();
  const pending = useListingNavigationPending();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const searching = q.length > 0;

  const missingDefaults = groups.filter(
    (group) => group.defaultValue?.length && !searchParams.has(group.paramKey),
  );
  useEffect(() => {
    if (pending || !missingDefaults.length) {
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const group of missingDefaults) {
          next.set(group.paramKey, (group.defaultValue ?? []).join(','));
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [pending, missingDefaults.map((group) => group.paramKey).join(','), setSearchParams]);

  const selectedIn = (params: URLSearchParams, group: ListingFilterGroup) =>
    params.has(group.paramKey)
      ? parseListingCsv(params.get(group.paramKey))
      : [...(group.defaultValue ?? [])];
  const selectedOf = (group: ListingFilterGroup) => selectedIn(searchParams, group);

  const setGroup = (
    group: ListingFilterGroup,
    next: readonly string[] | ((selected: string[]) => readonly string[]),
  ) =>
    setSearchParams(
      (prev) =>
        setListingCsvParam(
          prev,
          group.paramKey,
          typeof next === 'function' ? next(selectedIn(prev, group)) : next,
          { keepEmpty: Boolean(group.defaultValue?.length) },
        ),
      { replace: false, preventScrollReset: true },
    );

  const noDateKey = date?.noDateOption?.paramKey;
  const from = searchParams.get('from') ?? undefined;
  const to = searchParams.get('to') ?? undefined;
  const noDate = noDateKey ? searchParams.get(noDateKey) === '1' : false;
  const dateMode: DateMode = noDate ? 'no_date' : matchPresetForRange(from, to);
  const dateOn = Boolean(date && dateMode !== 'anytime');
  const dateLabel =
    noDate && date?.noDateOption
      ? date.noDateOption.triggerLabel
      : formatRangeLabel(dateMode === 'no_date' ? 'anytime' : dateMode, from, to);
  const setDate = (next: ListingDateParams) =>
    setSearchParams((prev) => setListingDateParams(prev, next, noDateKey), {
      replace: false,
      preventScrollReset: true,
    });

  const count = groups.reduce((n, group) => n + selectedOf(group).length, 0) + (dateOn ? 1 : 0);

  const clearAll = () =>
    setSearchParams(
      (prev) =>
        clearListingFilters(prev, {
          keys: [
            ...groups.map((group) => group.paramKey),
            ...(date ? ['from', 'to'] : []),
            ...(noDateKey ? [noDateKey] : []),
          ],
          defaults: Object.fromEntries(
            groups
              .filter((group) => group.defaultValue?.length)
              .map((group) => [group.paramKey, group.defaultValue ?? []]),
          ),
        }),
      { preventScrollReset: true },
    );

  const chips = [
    ...groups.flatMap((group) => {
      const selected = selectedOf(group);
      return selected.map((id) => (
        <Chip
          key={`${group.paramKey}-${id}`}
          onRemove={() => setGroup(group, (current) => toggle(current, id))}
        >
          {group.options.find((option) => option.id === id)?.name ?? id}
        </Chip>
      ));
    }),
    ...(date && dateOn
      ? [
          <Chip key="date" onRemove={() => setDate({})}>
            {`${date.title}: ${dateLabel}`}
          </Chip>,
        ]
      : []),
  ];

  return (
    <Filter onOpenChange={(open) => !open && setQuery('')}>
      <FilterTrigger count={count} className={className} />
      <FilterContent>
        <FilterHeader onClearAll={clearAll} canClear={count > 0} />
        <FilterSearch value={query} onChange={(event) => setQuery(event.target.value)} />
        <FilterChips>{chips}</FilterChips>
        <FilterSections>
          {view && !searching ? (
            <FilterSection title={view.title} defaultOpen>
              <RadioGroup value={view.value} onValueChange={view.onChange} className="gap-2">
                {view.options.map((option) => (
                  <FilterRadio key={option.id} value={option.id}>
                    {option.name}
                  </FilterRadio>
                ))}
              </RadioGroup>
            </FilterSection>
          ) : null}
          {groups.map((group, index) => {
            const selected = selectedOf(group);
            const shown = group.options.filter(
              (option) => !q || option.name.toLowerCase().includes(q),
            );
            if (searching && !shown.length) {
              return null;
            }
            const preset = findMatchingPreset(selected, group.presets);
            return (
              <FilterSection
                key={`${group.paramKey}-${searching}`}
                title={group.title}
                summary={preset?.label ?? (selected.length || undefined)}
                {...(searching ? { open: true } : { defaultOpen: index === 0 })}
              >
                {group.presets?.length && !searching ? (
                  <div className="flex flex-wrap gap-1">
                    {group.presets.map((option) => (
                      <Button
                        key={option.label}
                        type="button"
                        size="xs"
                        variant={option === preset ? 'secondary' : 'outline'}
                        aria-pressed={option === preset}
                        onClick={() => setGroup(group, selectionAfterPresetClick(selected, option))}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {shown.map((option) => (
                  <FilterCheckbox
                    key={option.id}
                    checked={selected.includes(option.id)}
                    onCheckedChange={() => setGroup(group, (current) => toggle(current, option.id))}
                  >
                    {option.name}
                  </FilterCheckbox>
                ))}
              </FilterSection>
            );
          })}
          {date && !searching ? (
            <ListingFilterDateSection
              date={date}
              mode={dateMode}
              summary={dateOn ? dateLabel : undefined}
              from={from}
              to={to}
              onChange={setDate}
            />
          ) : null}
        </FilterSections>
      </FilterContent>
    </Filter>
  );
}

function rangeFromUrl(from: string | undefined, to: string | undefined): DateRange | undefined {
  if (!from) {
    return undefined;
  }
  return { from: hyphenatedToDate(from), to: to ? hyphenatedToDate(to) : undefined };
}

function ListingFilterDateSection({
  date,
  mode,
  summary,
  from,
  to,
  onChange,
}: {
  date: ListingFilterDate;
  mode: DateMode;
  summary?: string;
  from?: string;
  to?: string;
  onChange: (next: ListingDateParams) => void;
}) {
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(() => rangeFromUrl(from, to));
  const shownMode: DateMode = picking ? 'custom' : mode;

  useEffect(() => {
    setDraft(rangeFromUrl(from, to));
  }, [from, to]);

  const choose = (value: string) => {
    const next = value as DateMode;
    setPicking(next === 'custom');
    if (next === 'custom') {
      setDraft(undefined);
      return;
    }
    if (next === 'anytime') {
      onChange({});
    } else if (next === 'no_date') {
      onChange({ noDate: true });
    } else {
      onChange(computeDatePresetRange(next));
    }
  };

  const select = (range: DateRange | undefined) => {
    if (!range?.from) {
      setDraft(undefined);
      return;
    }
    const next = nextDraftRange(draft, range);
    setDraft(next);
    if (next.from && next.to) {
      onChange({ from: hyphenatedFromDate(next.from), to: hyphenatedFromDate(next.to) });
      setPicking(false);
    }
  };

  return (
    <FilterSection title={date.title} summary={summary}>
      <RadioGroup value={shownMode} onValueChange={choose} className="gap-2">
        {LISTING_DATE_PRESETS.map((preset) => (
          <FilterRadio key={preset.id} value={preset.id}>
            {preset.label}
          </FilterRadio>
        ))}
        {date.noDateOption ? (
          <FilterRadio value="no_date">{date.noDateOption.label}</FilterRadio>
        ) : null}
      </RadioGroup>
      {shownMode === 'custom' ? (
        <Calendar
          mode="range"
          captionLayout="dropdown"
          {...date.calendarBounds}
          selected={draft}
          onSelect={select}
          defaultMonth={draft?.from}
          className="self-center p-0"
        />
      ) : null}
      {shownMode === 'no_date' && date.noDateOption ? (
        <p className="text-xs text-muted-foreground">{date.noDateOption.description}</p>
      ) : null}
    </FilterSection>
  );
}
