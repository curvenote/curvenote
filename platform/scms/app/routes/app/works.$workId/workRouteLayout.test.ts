// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  WORK_ROUTE_CONTENT_CLASS,
  WORK_ROUTE_WIDE_CONTENT_CLASS,
  workContentClass,
} from './workRouteLayout';

const widePage = {
  handle: { wideWorkContent: (loaderData: unknown) => loaderData === 'draft' },
  loaderData: 'draft',
};

describe('workContentClass', () => {
  it('is wide when a matched page asks for it', () => {
    expect(workContentClass([{ handle: undefined, loaderData: {} }, widePage])).toBe(
      WORK_ROUTE_WIDE_CONTENT_CLASS,
    );
  });

  it('stays at the work width when the page declines for its data', () => {
    expect(workContentClass([{ ...widePage, loaderData: 'submitted' }])).toBe(
      WORK_ROUTE_CONTENT_CLASS,
    );
  });

  it('ignores a handle that is not a function', () => {
    expect(workContentClass([{ handle: { wideWorkContent: true }, loaderData: {} }])).toBe(
      WORK_ROUTE_CONTENT_CLASS,
    );
  });
});
