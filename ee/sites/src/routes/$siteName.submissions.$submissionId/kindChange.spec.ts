// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { planKindChange } from './kindChange.js';

describe('planKindChange', () => {
  it('accepts a kind the collection already allows', () => {
    expect(
      planKindChange({
        inCollection: true,
        allow: false,
        canUpdateCollection: false,
      }),
    ).toEqual({ ok: true, allowInCollection: false });
  });

  it('does not allow again a kind the collection already has, even when asked to', () => {
    expect(
      planKindChange({
        inCollection: true,
        allow: true,
        canUpdateCollection: true,
      }),
    ).toEqual({ ok: true, allowInCollection: false });
  });

  it('allows a new kind in the collection when asked and permitted', () => {
    expect(
      planKindChange({
        inCollection: false,
        allow: true,
        canUpdateCollection: true,
      }),
    ).toEqual({ ok: true, allowInCollection: true });
  });

  it('refuses a kind the collection does not allow when not asked to allow it', () => {
    expect(
      planKindChange({
        inCollection: false,
        allow: false,
        canUpdateCollection: true,
      }),
    ).toEqual({ ok: false, status: 400, error: 'Selected kind is not in collection' });
  });

  it('refuses allowing a kind without permission to update the collection', () => {
    expect(
      planKindChange({
        inCollection: false,
        allow: true,
        canUpdateCollection: false,
      }),
    ).toEqual({
      ok: false,
      status: 403,
      error: 'You do not have permission to change this collection.',
    });
  });
});
