// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';
import { submissionSearchSql } from './search.server.js';

describe('submission search pattern', () => {
  test('a backslash matches literally while % and _ stay wildcards', () => {
    expect(submissionSearchSql('s', '50%_a\\b').values[0]).toBe('%50%_a\\\\b%');
  });
});

describe('submissionSearchSql', () => {
  test('matches the search on the given submission alias, skipping unfinished versions', () => {
    const sql = submissionSearchSql('s', 'okafor');
    expect(sql.sql).toContain('s.doi ILIKE');
    expect(sql.sql).toContain('sv.submission_id = s.id');
    expect(sql.values).toEqual([
      '%okafor%',
      ...UNFINISHED_VERSION_STATUSES,
      '%okafor%',
      '%okafor%',
      '%okafor%',
      '%okafor%',
    ]);
  });
});
