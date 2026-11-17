// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@curvenote/scms-db';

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

const findMany = vi.fn();

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: async () => ({ submissionVersion: { findFirst, findMany } }),
}));

import { dbGetDraftOnWorkVersion, dbGetUserFormDraftsOnWork } from './resume.server.js';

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

describe('dbGetUserFormDraftsOnWork', () => {
  const testSite = { name: 'test-site', title: 'Test Site', metadata: {} };

  beforeEach(() => {
    findMany.mockReset();
  });

  it("returns the work's form drafts with their site", async () => {
    findMany.mockResolvedValue([
      {
        id: 'sv_draft',
        status: 'DRAFT',
        metadata: { form: { template: 'test-form', version: 1 } },
        submission: { site: testSite },
      },
    ]);

    expect(await dbGetUserFormDraftsOnWork('w_4f2a', 'u_ana')).toEqual([
      { submissionVersionId: 'sv_draft', site: testSite },
    ]);
  });

  it('leaves out a DRAFT whose form stamp does not parse', async () => {
    findMany.mockResolvedValue([
      {
        id: 'sv_broken',
        status: 'DRAFT',
        metadata: { form: { template: 'test-form' } },
        submission: { site: testSite },
      },
    ]);

    expect(await dbGetUserFormDraftsOnWork('w_4f2a', 'u_ana')).toEqual([]);
  });

  it('asks the database only for drafts the user started on the work with a form template', async () => {
    findMany.mockResolvedValue([]);

    await dbGetUserFormDraftsOnWork('w_4f2a', 'u_ana');

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'DRAFT',
          submitted_by_id: 'u_ana',
          work_version: { work_id: 'w_4f2a' },
          metadata: { path: ['form', 'template'], not: Prisma.AnyNull },
        },
      }),
    );
  });
});
