import { Prisma } from '@curvenote/scms-db';
import type { Context } from '../../context.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { dateRangeSql } from '../listings/dateRange.server.js';
import { listingPageSql } from '../listings/paging.server.js';
import { escapeIlikePattern } from '../sites/submissions/search.server.js';

export interface MessageDTO {
  id: string;
  date_created: string;
  date_modified: string;
  module: string;
  type: string;
  status: string;
  payload: any;
  results: any;
}

export interface MessageCounts {
  total: number;
  /** The oldest message's `date_created`, or null with no messages. */
  earliestDateCreated: string | null;
  byModule: Record<string, number>;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
}

export type MessageListingSort = 'newest' | 'oldest';

/** A Platform › Messages listing query, as parsed from the page's URL. */
export interface MessageListingQuery {
  page: number;
  perPage: number;
  /** Matched against the message id, subject, sender and recipients. */
  q?: string;
  statuses: string[];
  types: string[];
  modules: string[];
  /** ISO `yyyy-mm-dd` window on `date_created`, both ends inclusive. */
  from?: string;
  to?: string;
  sort: MessageListingSort;
}

/**
 * The text search matches: the id, and the subject, sender and recipients
 * wherever each kind of message keeps them (outbound payload, inbound results,
 * or a legacy inbound payload's headers and envelope).
 */
const SEARCHABLE = Prisma.sql`concat_ws(' ',
  m.id,
  m.payload->>'subject', m.payload->'headers'->>'subject', m.results->>'subject',
  m.payload->>'from', m.payload->'headers'->>'from', m.payload->'envelope'->>'from',
  m.results->>'from',
  m.payload->>'to', m.payload->'headers'->>'to', m.payload->'envelope'->>'to', m.results->>'to'
)`;

export function messageListingWhereSql(query: MessageListingQuery): Prisma.Sql {
  const conds: Prisma.Sql[] = [];
  if (query.statuses.length) {
    conds.push(Prisma.sql`m.status IN (${Prisma.join(query.statuses)})`);
  }
  if (query.types.length) {
    conds.push(Prisma.sql`m.type IN (${Prisma.join(query.types)})`);
  }
  if (query.modules.length) {
    conds.push(Prisma.sql`m.module IN (${Prisma.join(query.modules)})`);
  }
  conds.push(...dateRangeSql('m.date_created', query));
  if (query.q) {
    conds.push(Prisma.sql`${SEARCHABLE} ILIKE ${`%${escapeIlikePattern(query.q)}%`}`);
  }
  return conds.length ? Prisma.join(conds, ' AND ') : Prisma.sql`TRUE`;
}

export function messageListingOrderSql(sort: MessageListingSort): Prisma.Sql {
  return sort === 'oldest'
    ? Prisma.sql`m.date_created ASC, m.id ASC`
    : Prisma.sql`m.date_created DESC, m.id DESC`;
}

/** One page of the messages matching `query`. */
export async function dbListMessages(query: MessageListingQuery): Promise<MessageDTO[]> {
  const prisma = await getPrismaClient();
  return prisma.$queryRaw<MessageDTO[]>`
    SELECT m.id, m.date_created, m.date_modified, m.module, m.type, m.status, m.payload,
      m.results
    FROM "Message" m
    WHERE ${messageListingWhereSql(query)}
    ORDER BY ${messageListingOrderSql(query.sort)}
    ${listingPageSql(query)}`;
}

/** How many messages match `query`, across all pages. */
export async function dbCountMessages(query: MessageListingQuery): Promise<number> {
  const prisma = await getPrismaClient();
  const [{ count }] = await prisma.$queryRaw<[{ count: number }]>`
    SELECT COUNT(*)::int AS count
    FROM "Message" m
    WHERE ${messageListingWhereSql(query)}`;
  return count;
}

export async function dbGetMessage(ctx: Context, messageId: string): Promise<MessageDTO | null> {
  const prisma = await getPrismaClient();

  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      date_created: true,
      date_modified: true,
      module: true,
      type: true,
      status: true,
      payload: true,
      results: true,
    },
  });

  return message;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function dbGetMessageCounts(ctx: Context): Promise<MessageCounts> {
  const prisma = await getPrismaClient();

  // Get total count and the oldest message's date
  const {
    _count: { _all: total },
    _min: { date_created: earliestDateCreated },
  } = await prisma.message.aggregate({ _count: { _all: true }, _min: { date_created: true } });

  // Get counts by module
  const moduleGroups = await prisma.message.groupBy({
    by: ['module'],
    _count: { _all: true },
  });

  // Get counts by status
  const statusGroups = await prisma.message.groupBy({
    by: ['status'],
    _count: { _all: true },
  });

  // Get counts by type
  const typeGroups = await prisma.message.groupBy({
    by: ['type'],
    _count: { _all: true },
  });

  const byModule: Record<string, number> = {};
  moduleGroups.forEach((group) => {
    byModule[group.module] = group._count._all;
  });

  const byStatus: Record<string, number> = {};
  statusGroups.forEach((group) => {
    byStatus[group.status] = group._count._all;
  });

  const byType: Record<string, number> = {};
  typeGroups.forEach((group) => {
    byType[group.type] = group._count._all;
  });

  return {
    total,
    earliestDateCreated,
    byModule,
    byStatus,
    byType,
  };
}
