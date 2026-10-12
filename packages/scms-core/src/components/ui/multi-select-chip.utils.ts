export interface MultiSelectChipOption {
  id: string;
  name: string;
}

/**
 * A named set of option ids. When the current selection is exactly this set
 * (order-insensitive) the chip shows the preset's `label` instead of a generic
 * summary, e.g. `{ label: 'Active', ids: ['PENDING', 'PUBLISHED'] }`.
 */
export interface MultiSelectChipPreset {
  label: string;
  ids: readonly string[];
}

export type MultiSelectChipSummary =
  | { kind: 'label-only'; text: string }
  | { kind: 'label-value'; prefix: string; value: string }
  | { kind: 'counted'; text: string };

export type MultiSelectChipSummaryInput = {
  label: string;
  options: readonly MultiSelectChipOption[];
  selectedIds: readonly string[];
  presets?: readonly MultiSelectChipPreset[];
  /** Value shown when nothing is selected (e.g. `"All"`). */
  allLabel?: string;
  /**
   * Count-first summaries: `(1) Pending`, `(3) Selected`, or a matching preset's
   * label on its own (`Active`). Off by default, which keeps the `Kind: Foo` /
   * `Kind: 3` form.
   */
  showCount?: boolean;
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
 * A selection equal to a preset → that preset's label.
 * Otherwise one option → its name, several → the count.
 */
export function formatMultiSelectChipSummary({
  label,
  options,
  selectedIds,
  presets,
  allLabel,
  showCount = false,
}: MultiSelectChipSummaryInput): MultiSelectChipSummary {
  const count = selectedIds.length;
  if (count === 0) {
    return allLabel
      ? { kind: 'label-value', prefix: label, value: allLabel }
      : { kind: 'label-only', text: label };
  }

  const preset = findMatchingPreset(selectedIds, presets);
  if (preset) {
    return showCount
      ? { kind: 'counted', text: preset.label }
      : { kind: 'label-value', prefix: label, value: preset.label };
  }

  if (count === 1) {
    const match = options.find((option) => option.id === selectedIds[0]);
    return showCount
      ? { kind: 'counted', text: `(1) ${match ? match.name : 'Selected'}` }
      : { kind: 'label-value', prefix: label, value: match ? match.name : '1' };
  }

  return showCount
    ? { kind: 'counted', text: `(${count}) Selected` }
    : { kind: 'label-value', prefix: label, value: String(count) };
}
