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

describe('formatMultiSelectChipSummary', () => {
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

  it('shows the first selection and how many more for several selections', () => {
    expect(
      formatMultiSelectChipSummary({ ...base, selectedIds: ['APPROVED', 'PENDING', 'REJECTED'] }),
    ).toEqual({ kind: 'label-value', prefix: 'Kind', value: 'Approved +2' });
  });

  it('names the first selection that is still an option', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['GONE', 'PENDING'] })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: 'Pending +1',
    });
  });

  it('falls back to the count when no selected id is an option', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: ['GONE', 'LOST'] })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: '2',
    });
  });

  it('shows the statuses, not the preset label, when the selection equals a preset', () => {
    expect(formatMultiSelectChipSummary({ ...base, selectedIds: presets[0].ids })).toEqual({
      kind: 'label-value',
      prefix: 'Kind',
      value: 'Pending +1',
    });
  });
});
