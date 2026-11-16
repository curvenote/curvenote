// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = {
  id: string;
  work_version_id: string;
  status: string;
  site_id: string;
  date_created: string;
};

type Query = {
  where: { work_version_id: string; status: string; submission: { site_id: string } };
  orderBy: { date_created: 'asc' | 'desc' };
};

const rows: Row[] = [];

function byDateCreated(direction: 'asc' | 'desc') {
  return (a: Row, b: Row) => {
    const ascending = a.date_created.localeCompare(b.date_created);
    if (direction === 'asc') {
      return ascending;
    }
    return -ascending;
  };
}

function findFirst({ where, orderBy }: Query) {
  const [first] = rows
    .filter(
      (candidate) =>
        candidate.work_version_id === where.work_version_id &&
        candidate.status === where.status &&
        candidate.site_id === where.submission.site_id,
    )
    .sort(byDateCreated(orderBy.date_created));
  if (!first) {
    return null;
  }
  return { id: first.id };
}

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: async () => ({ submissionVersion: { findFirst } }),
}));

import { dbGetDraftOnWorkVersion } from './resume.server.js';

function row(change: Partial<Row>): Row {
  return {
    id: 'sv-1',
    work_version_id: 'wv-1',
    status: 'DRAFT',
    site_id: 'site-test-site',
    date_created: '2026-11-03T10:00:00.000Z',
    ...change,
  };
}

describe('dbGetDraftOnWorkVersion', () => {
  beforeEach(() => {
    rows.length = 0;
  });

  it('finds the newest draft on the work version for the site', async () => {
    rows.push(
      row({ id: 'sv-old' }),
      row({ id: 'sv-new', date_created: '2026-11-03T11:00:00.000Z' }),
    );
    const draft = await dbGetDraftOnWorkVersion('site-test-site', 'wv-1');
    expect(draft).toEqual({ submissionVersionId: 'sv-new' });
  });

  it('finds nothing when the work version has no draft on the site', async () => {
    rows.push(
      row({ id: 'sv-sent', status: 'PENDING' }),
      row({ id: 'sv-other-site', site_id: 'site-neuro-letters' }),
      row({ id: 'sv-other-version', work_version_id: 'wv-2' }),
    );
    const draft = await dbGetDraftOnWorkVersion('site-test-site', 'wv-1');
    expect(draft).toBeNull();
  });
});
