// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseEach } from './parseEach.js';

const idSchema = z.object({ id: z.string() });

describe('parseEach', () => {
  it('keeps the entries the schema accepts, in order, and drops the rest', () => {
    expect(parseEach(idSchema, [{ id: 'aff1' }, null, { id: 7 }, { id: 'aff2' }])).toEqual([
      { id: 'aff1' },
      { id: 'aff2' },
    ]);
  });

  it('reads anything but a list as no entries', () => {
    expect(parseEach(idSchema, { id: 'aff1' })).toEqual([]);
  });
});
