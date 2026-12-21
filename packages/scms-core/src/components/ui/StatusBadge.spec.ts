// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { CircleCheck, CircleX, Clock, Globe, TriangleAlert, Circle } from 'lucide-react';
import { submissionStatusLook } from './StatusBadge.js';

describe('submissionStatusLook', () => {
  it('matches a known status regardless of case', () => {
    expect(submissionStatusLook('published')).toEqual({ variant: 'default', icon: Globe });
  });

  it('prefers a known status over its tags', () => {
    expect(submissionStatusLook('PENDING', [])).toEqual({ variant: 'yellow', icon: Clock });
    expect(submissionStatusLook('PENDING', ['error'])).toEqual({ variant: 'yellow', icon: Clock });
  });

  it('falls back on tags in the order error, warning, end', () => {
    expect(submissionStatusLook('DEPOSIT_FAILED', ['error', 'end'])).toEqual({
      variant: 'red',
      icon: CircleX,
    });
    expect(submissionStatusLook('CHECKING', ['warning', 'end'])).toEqual({
      variant: 'orange',
      icon: TriangleAlert,
    });
    expect(submissionStatusLook('ON_PMC', ['end'])).toEqual({
      variant: 'green',
      icon: CircleCheck,
    });
  });

  it('shows an unknown status without tags as outline', () => {
    expect(submissionStatusLook('SOMETHING_NEW')).toEqual({ variant: 'outline', icon: Circle });
    expect(submissionStatusLook(undefined)).toEqual({ variant: 'outline', icon: Circle });
  });
});
