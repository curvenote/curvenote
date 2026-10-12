// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  findMatchingPreset,
  selectionAfterPresetClick,
  formatMultiSelectChipSummary,
  multiSelectChipEmptyCopy,
} from './multi-select-chip.utils.js';

const options = [
  { id: 'PENDING', name: 'Pending' },
  { id: 'APPROVED', name: 'Approved' },
  { id: 'PUBLISHED', name: 'Published' },
  { id: 'UNPUBLISHED', name: 'Unpublished' },
  { id: 'RETRACTED', name: 'Retracted' },
  { id: 'REJECTED', name: 'Rejected' },
];

const presets = [
  { label: 'Active', ids: ['PENDING', 'PUBLISHED'] },
  { label: 'Inactive', ids: ['UNPUBLISHED', 'RETRACTED', 'REJECTED'] },
];

describe('multiSelectChipEmptyCopy', () => {
  it('uses the catalog-empty copy when there are no options', () => {
    expect(
      multiSelectChipEmptyCopy({
        optionsLength: 0,
        noResultsLabel: 'No matching tags.',
        emptyCatalogLabel: 'No tags yet',
      }),
    ).toBe('No tags yet');
  });

  it('uses the search-miss copy when options exist', () => {
    expect(
      multiSelectChipEmptyCopy({
        optionsLength: 3,
        noResultsLabel: 'No matching tags.',
        emptyCatalogLabel: 'No tags yet',
      }),
    ).toBe('No matching tags.');
  });

  it('falls back to the search-miss copy when the catalog-empty copy is omitted', () => {
    expect(
      multiSelectChipEmptyCopy({ optionsLength: 0, noResultsLabel: 'No matching kinds.' }),
    ).toBe('No matching kinds.');
  });
});

describe('findMatchingPreset', () => {
  it('matches the exact set regardless of order', () => {
    expect(findMatchingPreset(['PUBLISHED', 'PENDING'], presets)?.label).toBe('Active');
    expect(findMatchingPreset(['REJECTED', 'UNPUBLISHED', 'RETRACTED'], presets)?.label).toBe(
      'Inactive',
    );
  });

  it('does not match subsets, supersets or overlaps', () => {
    expect(findMatchingPreset(['PENDING'], presets)).toBeUndefined();
    expect(findMatchingPreset(['PENDING', 'PUBLISHED', 'APPROVED'], presets)).toBeUndefined();
    expect(findMatchingPreset(['PENDING', 'REJECTED'], presets)).toBeUndefined();
  });

  it('returns the first preset when several share the same ids', () => {
    const dup = [
      { label: 'First', ids: ['A', 'B'] },
      { label: 'Second', ids: ['B', 'A'] },
    ];
    expect(findMatchingPreset(['A', 'B'], dup)?.label).toBe('First');
  });

  it('never matches an empty selection to an empty preset-free list', () => {
    expect(findMatchingPreset([], [])).toBeUndefined();
    expect(findMatchingPreset(['A'])).toBeUndefined();
  });
});

describe('selectionAfterPresetClick', () => {
  const [active, inactive] = presets;

  it('replaces the current selection with the preset ids', () => {
    expect(selectionAfterPresetClick([], active)).toEqual(['PENDING', 'PUBLISHED']);
    expect(selectionAfterPresetClick(['REJECTED'], active)).toEqual(['PENDING', 'PUBLISHED']);
    expect(selectionAfterPresetClick(['PENDING', 'PUBLISHED'], inactive)).toEqual([
      'UNPUBLISHED',
      'RETRACTED',
      'REJECTED',
    ]);
  });

  it('replaces a superset or partial overlap rather than clearing', () => {
    expect(selectionAfterPresetClick(['PENDING', 'PUBLISHED', 'APPROVED'], active)).toEqual([
      'PENDING',
      'PUBLISHED',
    ]);
    expect(selectionAfterPresetClick(['PENDING'], active)).toEqual(['PENDING', 'PUBLISHED']);
  });

  it('clears when the preset is already exactly selected, in any order', () => {
    expect(selectionAfterPresetClick(['PENDING', 'PUBLISHED'], active)).toEqual([]);
    expect(selectionAfterPresetClick(['PUBLISHED', 'PENDING'], active)).toEqual([]);
  });

  it('does not mutate the preset ids', () => {
    const result = selectionAfterPresetClick([], active);
    result.push('X');
    expect(active.ids).toEqual(['PENDING', 'PUBLISHED']);
  });
});

describe('formatMultiSelectChipSummary (prefixed, the default)', () => {
  const base = { label: 'Kind', options };

  it('shows the bare label when nothing is selected and there is no allLabel', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: [] })).toEqual({
      kind: 'label-only',
      text: 'Kind',
    });
  });

  it('shows "Label: All" when nothing is selected and allLabel is set', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: [], allLabel: 'All' })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: 'All',
    });
  });

  it('shows the option name for one selection', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING'] })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: 'Pending',
    });
  });

  it('falls back to "1" when the single selected id is not an option', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['GONE'] })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: '1',
    });
  });

  it('shows the count for several selections', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING', 'APPROVED'] })).toEqual(
      { kind: 'label-value', prefix: 'Kind', value: '2' },
    );
  });

  it('shows the preset label after the prefix when a preset matches', () => {
    expect(
      formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING', 'PUBLISHED'], presets }),
    ).toEqual({ kind: 'label-value', prefix: 'Kind', value: 'Active' });
  });
});

describe('formatMultiSelectChipSummary (showCount)', () => {
  const base = { label: 'Status', options, presets, allLabel: 'All', showCount: true };

  it('keeps "Label: All" when nothing is selected', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: [] })).toEqual({
      kind: 'label-value',
      prefix: 'Status',
      value: 'All',
    });
  });

  it('shows "(1) Name" for one selection', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING'] })).toEqual({
      kind: 'counted',
      text: '(1) Pending',
    });
  });

  it('shows just the preset label when the selection equals a preset', () => {
    expect(
      formatMultiSelectChipSummary({ ...base, selectedIds: ['PUBLISHED', 'PENDING'] }),
    ).toEqual({ kind: 'counted', text: 'Active' });
    expect(
      formatMultiSelectChipSummary({
        ...base,
        selectedIds: ['UNPUBLISHED', 'RETRACTED', 'REJECTED'],
      }),
    ).toEqual({ kind: 'counted', text: 'Inactive' });
  });

  it('shows "(N) Selected" for a multi-selection that is not a preset', () => {
    expect(
      formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING', 'PUBLISHED', 'APPROVED'] }),
    ).toEqual({ kind: 'counted', text: '(3) Selected' });
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['PENDING', 'REJECTED'] })).toEqual(
      { kind: 'counted', text: '(2) Selected' },
    );
  });

  it('shows "(1) Selected" when the single selected id is not an option', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['GONE'] })).toEqual({
      kind: 'counted',
      text: '(1) Selected',
    });
  });

  it('prefers a preset over the single-name form when a one-id preset matches', () => {
    expect(
      formatMultiSelectChipSummary({
        ...base,
        presets: [{ label: 'Queue', ids: ['PENDING'] }],
        selectedIds: ['PENDING'],
      }),
    ).toEqual({ kind: 'counted', text: 'Queue' });
  });
});
