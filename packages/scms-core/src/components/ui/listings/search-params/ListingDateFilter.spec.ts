// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { nextDraftRange } from './ListingDateFilter.js';

const nov20 = new Date(2026, 10, 20);
const dec5 = new Date(2026, 11, 5);

describe('nextDraftRange', () => {
  it('keeps only the start when the first click of an empty range gives one day', () => {
    expect(nextDraftRange(undefined, { from: nov20, to: nov20 })).toEqual({
      from: nov20,
      to: undefined,
    });
    expect(nextDraftRange({ from: undefined }, { from: nov20, to: nov20 })).toEqual({
      from: nov20,
      to: undefined,
    });
  });

  it('completes the range on the second click', () => {
    expect(nextDraftRange({ from: nov20 }, { from: nov20, to: dec5 })).toEqual({
      from: nov20,
      to: dec5,
    });
  });

  it('gives a one-day range when the start day is clicked again', () => {
    expect(nextDraftRange({ from: nov20 }, { from: nov20, to: nov20 })).toEqual({
      from: nov20,
      to: nov20,
    });
  });

  it('changes a committed range as the calendar returns it', () => {
    expect(nextDraftRange({ from: nov20, to: dec5 }, { from: dec5, to: dec5 })).toEqual({
      from: dec5,
      to: dec5,
    });
  });
});
