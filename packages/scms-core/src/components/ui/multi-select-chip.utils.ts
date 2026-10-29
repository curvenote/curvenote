export interface MultiSelectChipOption {
  id: string;
  name: string;
}

/**
 * A named set of option ids, a shortcut for selecting them all at once, e.g.
 * `{ label: 'Active', ids: ['PENDING', 'PUBLISHED'] }`. The popover marks it when the
 * selection is exactly this set (order-insensitive).
 */
export interface MultiSelectChipPreset {
  label: string;
  ids: readonly string[];
}

export type MultiSelectChipSummary =
  { kind: 'label-only'; text: string } | { kind: 'label-value'; prefix: string; value: string };

export type MultiSelectChipSummaryInput = {
  label: string;
  options: readonly MultiSelectChipOption[];
  selectedIds: readonly string[];
  /** Value shown when nothing is selected (e.g. `"All"`). */
  allLabel?: string;
};

export type MultiSelectChipEmptyCopyInput = {
  optionsLength: number;
  noResultsLabel: string;
  emptyCatalogLabel?: string;
};

/**
 * Copy for the chip popover empty state.
 *
 * Catalog-empty (`optionsLength === 0`) and search-miss are different
 * product states and must not share one string when `emptyCatalogLabel` is set.
 */
export function multiSelectChipEmptyCopy(input: MultiSelectChipEmptyCopyInput): string {
  if (input.optionsLength === 0 && input.emptyCatalogLabel) {
    return input.emptyCatalogLabel;
  }
  return input.noResultsLabel;
}

/** First preset whose ids are exactly the selected ids, ignoring order. */
export function findMatchingPreset(
  selectedIds: readonly string[],
  presets: readonly MultiSelectChipPreset[] = [],
): MultiSelectChipPreset | undefined {
  const selected = new Set(selectedIds);
  return presets.find((preset) => {
    const ids = new Set(preset.ids);
    return ids.size === selected.size && [...ids].every((id) => selected.has(id));
  });
}

/**
 * Selection after clicking a preset row: the preset's ids replace the current
 * selection, and clicking the preset that is already exactly selected clears.
 */
export function selectionAfterPresetClick(
  selectedIds: readonly string[],
  preset: MultiSelectChipPreset,
): string[] {
  return findMatchingPreset(selectedIds, [preset]) ? [] : [...preset.ids];
}

/**
 * Top-level label for the chip trigger.
 *
 * Nothing selected → `Label: All` (or just `Label` without `allLabel`).
 * One option → its name, several → `First +N`, also when they equal a preset.
 */
export function formatMultiSelectChipSummary({
  label,
  options,
  selectedIds,
  allLabel,
}: MultiSelectChipSummaryInput): MultiSelectChipSummary {
  const count = selectedIds.length;
  if (count === 0) {
    return allLabel
      ? { kind: 'label-value', prefix: label, value: allLabel }
      : { kind: 'label-only', text: label };
  }

  const first = selectedIds
    .map((id) => options.find((option) => option.id === id))
    .find((option) => option !== undefined);
  const value = first ? (count === 1 ? first.name : `${first.name} +${count - 1}`) : undefined;
  return { kind: 'label-value', prefix: label, value: value ?? String(count) };
}
