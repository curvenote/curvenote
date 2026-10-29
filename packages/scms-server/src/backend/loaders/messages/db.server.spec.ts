// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Prisma } from '@curvenote/scms-db';
import {
  dbCountMessages,
  dbListMessages,
  messageListingOrderSql,
  messageListingWhereSql,
  type MessageListingQuery,
} from './db.server.js';

vi.mock('../../prisma.server', () => ({
  getPrismaClient: vi.fn(),
}));

const QUERY: MessageListingQuery = {
  page: 1,
  perPage: 25,
  statuses: [],
  types: [],
  modules: [],
  sort: 'newest',
};

function query(overrides: Partial<MessageListingQuery>): MessageListingQuery {
  return { ...QUERY, ...overrides };
}

/** The SQL text with whitespace collapsed, for readable assertions. */
function text(sql: Prisma.Sql): string {
  return sql.sql.replace(/\s+/g, ' ').trim();
}

describe('messageListingWhereSql', () => {
  test('no filters match every message', () => {
    expect(text(messageListingWhereSql(QUERY))).toBe('TRUE');
  });

  test('each multi-select matches any of its values', () => {
    const sql = messageListingWhereSql(
      query({ statuses: ['ERROR', 'PARTIAL'], types: ['inbound_email'], modules: ['DEPOSIT'] }),
    );
    expect(text(sql)).toBe('m.status IN (?,?) AND m.type IN (?) AND m.module IN (?)');
    expect(sql.values).toEqual(['ERROR', 'PARTIAL', 'inbound_email', 'DEPOSIT']);
  });

  test('a date window bounds date_created, taking in the whole of the last day', () => {
    const sql = messageListingWhereSql(query({ from: '2026-10-01', to: '2026-10-14' }));
    expect(text(sql)).toBe('m.date_created >= ? AND m.date_created < ?');
    expect(sql.values).toEqual(['2026-10-01', '2026-10-15']);
  });

  test('search matches the id, subject, sender and recipients as one bound pattern', () => {
    const sql = messageListingWhereSql(query({ q: 'manuscript' }));
    const where = text(sql);
    expect(where).toContain('m.id');
    for (const field of ['subject', 'from', 'to']) {
      expect(where).toContain(`m.payload->>'${field}'`);
      expect(where).toContain(`m.payload->'headers'->>'${field}'`);
      expect(where).toContain(`m.results->>'${field}'`);
    }
    expect(where).toContain(`m.payload->'envelope'->>'from'`);
    expect(where).toMatch(/\) ILIKE \?$/);
    expect(sql.values).toEqual(['%manuscript%']);
  });

  test('a backslash in the search matches literally', () => {
    expect(messageListingWhereSql(query({ q: 'a\\b' })).values).toEqual(['%a\\\\b%']);
  });

  test('filters, dates and search combine with AND', () => {
    const sql = messageListingWhereSql(
      query({ statuses: ['ERROR'], from: '2026-10-01', q: 'deposit' }),
    );
    expect(text(sql)).toMatch(/^m\.status IN \(\?\) AND m\.date_created >= \? AND concat_ws/);
    expect(sql.values).toEqual(['ERROR', '2026-10-01', '%deposit%']);
  });
});

describe('messageListingOrderSql', () => {
  test('newest first by default, with the id breaking ties', () => {
    expect(text(messageListingOrderSql('newest'))).toBe('m.date_created DESC, m.id DESC');
  });

  test('oldest first on request', () => {
    expect(text(messageListingOrderSql('oldest'))).toBe('m.date_created ASC, m.id ASC');
  });
});

describe('message listing queries', () => {
  const queryRaw = vi.fn();

  beforeEach(async () => {
    queryRaw.mockReset();
    const { getPrismaClient } = await import('../../prisma.server.js');
    vi.mocked(getPrismaClient).mockResolvedValue({ $queryRaw: queryRaw } as any);
  });

  /** The SQL text and values of the one raw query run, as Prisma would build it. */
  async function captured() {
    const { Prisma: P } = await import('@curvenote/scms-db');
    const [strings, ...values] = queryRaw.mock.calls[0];
    const sql = P.sql(strings, ...values);
    return { sql: text(sql), values: sql.values };
  }

  test('lists one page, filtered and sorted', async () => {
    queryRaw.mockResolvedValue([]);
    await dbListMessages(query({ page: 3, perPage: 50, modules: ['DEPOSIT'], sort: 'oldest' }));
    const { sql, values } = await captured();
    expect(sql).toContain('FROM "Message" m WHERE m.module IN (?)');
    expect(sql).toContain('ORDER BY m.date_created ASC, m.id ASC LIMIT ? OFFSET ?');
    expect(values).toEqual(['DEPOSIT', 50, 100]);
  });

  test('counts every match, without paging', async () => {
    queryRaw.mockResolvedValue([{ count: 7 }]);
    const count = await dbCountMessages(query({ page: 2, statuses: ['ERROR'] }));
    expect(count).toBe(7);
    const { sql, values } = await captured();
    expect(sql).toBe('SELECT COUNT(*)::int AS count FROM "Message" m WHERE m.status IN (?)');
    expect(values).toEqual(['ERROR']);
  });
});
