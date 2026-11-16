// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { readKindChecks } from './kindChecks.js';

describe('readKindChecks', () => {
  it('keeps each listed check with its options', () => {
    expect(readKindChecks([{ id: 'title-exists' }, { id: 'keywords-length', max: 15 }])).toEqual([
      { id: 'title-exists' },
      { id: 'keywords-length', max: 15 },
    ]);
  });

  it('drops entries without an id', () => {
    expect(readKindChecks([null, { optional: true }, { id: 'license-exists' }])).toEqual([
      { id: 'license-exists' },
    ]);
  });

  it('reads anything but a list as no checks', () => {
    expect(readKindChecks({ id: 'license-exists' })).toEqual([]);
  });
});
