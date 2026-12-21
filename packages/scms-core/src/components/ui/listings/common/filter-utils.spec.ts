// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { FilterDefinition } from './types.js';
import { applyFilterToggle, applyGroupValue, createAllFiltersState } from './filter-utils.js';

const pending: FilterDefinition = { key: 'pending', value: true, label: 'Pending' };
const disabled: FilterDefinition = { key: 'disabled', value: true, label: 'Disabled' };
const admin: FilterDefinition = { key: 'role', value: 'admin', label: 'Admin', groupKey: 'role' };

describe('applyFilterToggle', () => {
  it('turns "All" off when a filter goes on', () => {
    expect(applyFilterToggle(createAllFiltersState(), pending)).toEqual({ pending_true: true });
  });

  it('adds a filter beside the ones already on', () => {
    expect(applyFilterToggle({ pending_true: true }, disabled)).toEqual({
      pending_true: true,
      disabled_true: true,
    });
  });

  it('turns "All" back on when the last filter goes off', () => {
    expect(applyFilterToggle({ pending_true: true }, pending)).toEqual(createAllFiltersState());
  });

  it('sets a grouped filter as its group value', () => {
    expect(applyFilterToggle(createAllFiltersState(), admin)).toEqual({ role: 'admin' });
  });
});

describe('applyGroupValue', () => {
  it('replaces the group value and turns "All" off', () => {
    expect(applyGroupValue(createAllFiltersState(), 'role', 'editor')).toEqual({ role: 'editor' });
  });

  it('clears the group, keeping the other filters', () => {
    expect(applyGroupValue({ role: 'admin', pending_true: true }, 'role', undefined)).toEqual({
      pending_true: true,
    });
  });

  it('turns "All" on when clearing leaves nothing on', () => {
    expect(applyGroupValue({ role: 'admin' }, 'role', undefined)).toEqual(createAllFiltersState());
  });
});
