// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { listingPageSql } from './paging.server.js';

describe('listingPageSql', () => {
  test('page 1 starts at the first row', () => {
    const sql = listingPageSql({ page: 1, perPage: 25 });
    expect(sql.sql).toBe('LIMIT ? OFFSET ?');
    expect(sql.values).toEqual([25, 0]);
  });

  test('later pages skip the rows of the pages before them', () => {
    expect(listingPageSql({ page: 3, perPage: 50 }).values).toEqual([50, 100]);
  });
});
