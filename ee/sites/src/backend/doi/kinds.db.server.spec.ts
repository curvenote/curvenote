// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';
import { dbGetSubmissionKindId, dbListKindMappings } from './kinds.db.server.js';
import { makeDeps } from './testing.js';

// The real package boots Prisma and the pg adapter; nothing here needs it.
vi.mock('@curvenote/scms-db', () => ({
  ActivityType: { SITE_DOI_CONFIG_UPDATED: 'SITE_DOI_CONFIG_UPDATED' },
}));
vi.mock('@curvenote/scms-server', () => ({}));

describe('dbListKindMappings', () => {
  test('shows a DOI content type Curvenote does not have as not eligible', async () => {
    const { deps, prisma } = makeDeps();
    prisma.submissionKind.findMany.mockResolvedValue([
      { id: 'kind-news', name: 'News', content: {}, doi_content_type: 'DATASET' },
    ]);

    expect(await dbListKindMappings(deps.prisma, 'site-a')).toEqual([
      { id: 'kind-news', title: 'News', doiContentType: null, publishedCount: 0 },
    ]);
  });

  test('lists every kind of the site with its title and content type', async () => {
    const { deps, prisma } = makeDeps();
    prisma.submissionKind.findMany.mockResolvedValue([
      {
        id: 'kind-article',
        name: 'Article',
        content: { title: 'Research Article' },
        doi_content_type: null,
      },
      { id: 'kind-blog', name: 'Blog', content: {}, doi_content_type: 'PREPRINT' },
    ]);

    expect(await dbListKindMappings(deps.prisma, 'site-a')).toEqual([
      { id: 'kind-article', title: 'Research Article', doiContentType: null, publishedCount: 0 },
      { id: 'kind-blog', title: 'Blog', doiContentType: 'PREPRINT', publishedCount: 0 },
    ]);
  });

  test('counts the published submissions of each kind in one grouped query', async () => {
    const { deps, prisma } = makeDeps();
    prisma.submissionKind.findMany.mockResolvedValue([
      { id: 'kind-article', name: 'Article', content: {}, doi_content_type: null },
      { id: 'kind-post', name: 'Post', content: {}, doi_content_type: 'PREPRINT' },
    ]);
    prisma.submission.groupBy.mockResolvedValue([{ kind_id: 'kind-post', _count: { id: 5 } }]);

    const rows = await dbListKindMappings(deps.prisma, 'site-a');

    expect(rows.map((kind) => [kind.id, kind.publishedCount])).toEqual([
      ['kind-article', 0],
      ['kind-post', 5],
    ]);
    expect(prisma.submission.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.submission.groupBy).toHaveBeenCalledWith({
      by: ['kind_id'],
      where: { site_id: 'site-a', versions: { some: { status: 'PUBLISHED' } } },
      _count: { id: true },
    });
  });
});

describe('dbGetSubmissionKindId', () => {
  test('returns the kind of a submission on the site', async () => {
    const { deps, prisma } = makeDeps();
    prisma.submission.findFirst.mockResolvedValue({ kind_id: 'kind-post' });

    expect(await dbGetSubmissionKindId(deps.prisma, { siteId: 'site-a', submissionId: 's1' })).toBe(
      'kind-post',
    );
    expect(prisma.submission.findFirst).toHaveBeenCalledWith({
      where: { id: 's1', site_id: 'site-a' },
      select: { kind_id: true },
    });
  });

  test('returns null for a submission that is not on the site', async () => {
    const { deps, prisma } = makeDeps();
    prisma.submission.findFirst.mockResolvedValue(null);

    expect(
      await dbGetSubmissionKindId(deps.prisma, { siteId: 'site-a', submissionId: 'other' }),
    ).toBeNull();
  });
});
