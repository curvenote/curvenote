// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContext } from '@curvenote/scms-server';

const server = vi.hoisted(() => ({
  prisma: {
    submission: { findFirst: vi.fn() },
    collection: { findMany: vi.fn() },
    magicLink: { findMany: vi.fn() },
    magicLinkAccess: { groupBy: vi.fn() },
    checkServiceRun: { findMany: vi.fn() },
  },
}));
vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: async () => server.prisma,
  activitySubmissionVersionRefSelect: {},
  activityWorkVersionRefSelect: {},
  siteWorkWorkVersionWithWorkSelect: {},
}));

import {
  dbGetSubmissionCheckServiceRunsByWorkVersionIds,
  dbListMagicLinksForSubmission,
  dbLoadSubmissionDetail,
} from './db.server.js';

const ctx = { site: { id: 'site-a' } } as SiteContext;

beforeEach(() => {
  vi.clearAllMocks();
  server.prisma.collection.findMany.mockResolvedValue([]);
});

describe('dbLoadSubmissionDetail', () => {
  it('leaves out DRAFT and INCOMPLETE versions and their activity', async () => {
    server.prisma.submission.findFirst.mockResolvedValue({ id: 'sub-1', versions: [{ id: 'v1' }] });
    await dbLoadSubmissionDetail(ctx, 'sub-1');

    const { select } = server.prisma.submission.findFirst.mock.calls[0][0];
    expect(select.versions.where).toEqual({ status: { notIn: ['DRAFT', 'INCOMPLETE'] } });
    expect(select.activity.where).toEqual({
      OR: [
        { submission_version_id: null },
        { submission_version: { status: { notIn: ['DRAFT', 'INCOMPLETE'] } } },
      ],
    });
  });

  it("reads the site's DOI setup with the submission", async () => {
    server.prisma.submission.findFirst.mockResolvedValue({ id: 'sub-1', versions: [{ id: 'v1' }] });
    await dbLoadSubmissionDetail(ctx, 'sub-1');

    const { select } = server.prisma.submission.findFirst.mock.calls[0][0];
    expect(select.site).toEqual({ select: { doiConfig: { select: { status: true } } } });
  });

  it('treats a submission with only DRAFT or INCOMPLETE versions as not found', async () => {
    server.prisma.submission.findFirst.mockResolvedValue({ id: 'sub-1', versions: [] });
    expect(await dbLoadSubmissionDetail(ctx, 'sub-1')).toBeNull();
  });
});

describe('dbListMagicLinksForSubmission', () => {
  it("0.4-2: lists only the links made on this site for this submission (data.siteName and data.submissionId), not another site's links naming it", async () => {
    server.prisma.magicLink.findMany.mockResolvedValue([]);
    await dbListMagicLinksForSubmission('site-a', 'sub-1');

    const { where } = server.prisma.magicLink.findMany.mock.calls[0][0];
    expect(where).toEqual({
      AND: [
        { data: { path: ['submissionId'], equals: 'sub-1' } },
        { data: { path: ['siteName'], equals: 'site-a' } },
      ],
    });
  });
});

describe('dbGetSubmissionCheckServiceRunsByWorkVersionIds', () => {
  it('leaves out the runs of checks the user may not see', async () => {
    server.prisma.checkServiceRun.findMany.mockResolvedValue([]);
    await dbGetSubmissionCheckServiceRunsByWorkVersionIds(['wv-1'], {
      excludeKinds: ['example-gated'],
    });
    expect(server.prisma.checkServiceRun.findMany.mock.calls[0][0].where).toEqual({
      work_version_id: { in: ['wv-1'] },
      kind: { notIn: ['example-gated'] },
    });
  });

  it('filters on no kind when nothing is hidden', async () => {
    server.prisma.checkServiceRun.findMany.mockResolvedValue([]);
    await dbGetSubmissionCheckServiceRunsByWorkVersionIds(['wv-1']);
    expect(server.prisma.checkServiceRun.findMany.mock.calls[0][0].where).toEqual({
      work_version_id: { in: ['wv-1'] },
    });
  });
});
