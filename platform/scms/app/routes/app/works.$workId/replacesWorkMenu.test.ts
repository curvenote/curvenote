// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { replacesWorkMenu } from './replacesWorkMenu';

const draftPage = {
  handle: { replacesWorkMenu: (loaderData: unknown) => loaderData === 'draft' },
  loaderData: 'draft',
};

describe('replacesWorkMenu', () => {
  it('is true when a page below says it draws its own menu for its data', () => {
    expect(replacesWorkMenu([{ handle: undefined, loaderData: {} }, draftPage])).toBe(true);
  });

  it('is false when that page says no for its data', () => {
    expect(replacesWorkMenu([{ ...draftPage, loaderData: 'submitted' }])).toBe(false);
  });

  it('is false when no page has a say', () => {
    expect(
      replacesWorkMenu([
        { handle: undefined, loaderData: {} },
        { handle: { replacesWorkMenu: true }, loaderData: {} },
      ]),
    ).toBe(false);
  });
});
