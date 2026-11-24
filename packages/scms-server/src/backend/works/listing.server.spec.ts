// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { Prisma } from '@curvenote/scms-db';

const queryRaw = vi.fn(async (..._args: unknown[]) => [] as unknown[]);
vi.mock('../prisma.server.js', () => ({
  getPrismaClient: async () => ({
    $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) =>
      queryRaw(Prisma.sql(strings, ...values)),
  }),
}));

const { draftWorkSql, incompleteOnlySubmissionWorkSql, workSearchSql, dbListMyWorkIds } =
  await import('./listing.server.js');

describe('incompleteOnlySubmissionWorkSql', () => {
  test('needs one work version, one submission, and no version other than INCOMPLETE', () => {
    const sql = incompleteOnlySubmissionWorkSql('w').sql;
    expect(sql).toContain('FROM "WorkVersion" wv WHERE wv.work_id = w.id) = 1');
    expect(sql).toContain('FROM "Submission" s WHERE s.work_id = w.id) = 1');
    expect(sql).toContain("sv.status <> 'INCOMPLETE'");
    expect(sql).not.toContain('DRAFT');
  });
});

describe('draftWorkSql', () => {
  test('is all work versions draft, or an INCOMPLETE-only submission', () => {
    const sql = draftWorkSql('w').sql;
    expect(sql).toContain('wv.draft = FALSE');
    expect(sql).toContain(' OR ');
    expect(sql).toContain("sv.status <> 'INCOMPLETE'");
  });
});

describe('workSearchSql', () => {
  test('a backslash matches literally while % and _ stay wildcards', () => {
    expect(workSearchSql('w', '50%_a\\b').values[0]).toBe('%50%_a\\\\b%');
  });

  test('matches the work DOI and the non-draft versions', () => {
    const sql = workSearchSql('w', 'okafor').sql;
    expect(sql).toContain('w.doi ILIKE');
    expect(sql).toContain('wv.draft = FALSE');
    expect(sql).toContain("immutable_array_to_string(wv.authors, ' ') ILIKE");
  });
});

describe('dbListMyWorkIds', () => {
  test('leaves out draft works and pages with LIMIT and OFFSET', async () => {
    queryRaw.mockImplementation(async (sql) =>
      (sql as Prisma.Sql).sql.includes('AS count') ? [{ count: BigInt(42) }] : [{ id: 'w1' }],
    );
    const result = await dbListMyWorkIds('u1', { page: 3, perPage: 15, siteNames: [] });
    expect(result).toEqual({ ids: ['w1'], total: 42 });

    const [list] = queryRaw.mock.calls.map(([sql]) => sql as Prisma.Sql);
    expect(list.sql).toContain('AND NOT (');
    expect(list.sql).toContain('LIMIT');
    expect(list.values.slice(-2)).toEqual([15, 30]);
  });

  test('orders by created or modified date, newest or oldest first', async () => {
    queryRaw.mockClear();
    queryRaw.mockImplementation(async () => [{ count: BigInt(0) }]);
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, siteNames: [] });
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, siteNames: [], sort: 'recent_modified' });
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, siteNames: [], sort: 'oldest_created' });
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, siteNames: [], sort: 'oldest_modified' });
    const [byCreated, , byModified, , oldestCreated, , oldestModified] = queryRaw.mock.calls.map(
      ([sql]) => (sql as Prisma.Sql).sql,
    );
    expect(byCreated).toContain('w.date_created DESC, w.id ASC');
    expect(byCreated).not.toContain('date_modified');
    expect(byModified).toContain('w.date_modified DESC, w.date_created DESC, w.id ASC');
    expect(oldestCreated).toContain('w.date_created ASC, w.id ASC');
    expect(oldestModified).toContain('w.date_modified ASC, w.date_created ASC, w.id ASC');
  });

  test('adds the search and site filter when given', async () => {
    queryRaw.mockClear();
    queryRaw.mockImplementation(async () => [{ count: BigInt(0) }]);
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, q: 'okafor', siteNames: ['test-site'] });
    const [list] = queryRaw.mock.calls.map(([sql]) => sql as Prisma.Sql);
    expect(list.sql).toContain('w.doi ILIKE');
    expect(list.sql).toContain('site.name IN');
    expect(list.values).toContain('test-site');
    expect(list.sql).not.toContain('wu.role');
  });

  test('filters on the highest role when roles are given', async () => {
    queryRaw.mockClear();
    queryRaw.mockImplementation(async () => [{ count: BigInt(0) }]);
    await dbListMyWorkIds('u1', { page: 1, perPage: 15, siteNames: [], roles: ['CONTRIBUTOR'] });
    const [list, count] = queryRaw.mock.calls.map(([sql]) => sql as Prisma.Sql);
    for (const sql of [list, count]) {
      expect(sql.sql).toContain("MIN(CASE wu.role WHEN 'OWNER' THEN 1");
      expect(sql.values).toContain('CONTRIBUTOR');
    }
    expect(list.sql).toMatch(/ORDER BY w\.date_created DESC, w\.id ASC/);
  });
});
