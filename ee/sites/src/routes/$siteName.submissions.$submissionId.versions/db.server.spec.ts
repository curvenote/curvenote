// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { SiteContext } from '@curvenote/scms-server';
import { getPrismaClient } from '@curvenote/scms-server';
import { dbLoadSubmissionVersionsTimeline } from './db.server.js';

// db.server only needs these two from the server package. Mocking the module outright,
// rather than spreading the real one, keeps the whole server (prisma, config) out of the
// test — importing it took longer than vitest's hook timeout on CI.
// The module under test and its one transitive import need exactly these two
// exports, so the factory replaces the module outright. Spreading
// `importOriginal()` here would load the whole server package — seconds inside
// a hook — for exports nothing reads.
vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(),
  getConfiguredWorkflow: vi.fn(() => ({
    states: {
      PUBLISHED: { label: 'Published', tags: ['end'] },
      IN_REVIEW: { label: 'In review' },
    },
  })),
}));

const ctx = {
  site: { id: 'site-a' },
  $config: {},
} as SiteContext;

describe('dbLoadSubmissionVersionsTimeline', () => {
  let mockPrisma: {
    submission: { findFirst: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma = {
      submission: { findFirst: vi.fn() },
    };
    vi.mocked(getPrismaClient).mockResolvedValue(mockPrisma as never);
  });

  it('returns null when the submission is not on the site', async () => {
    mockPrisma.submission.findFirst.mockResolvedValue(null);

    const result = await dbLoadSubmissionVersionsTimeline(ctx, 'sub-missing');

    expect(result).toBeNull();
  });

  it('returns versions newest-first with tag and status labels', async () => {
    mockPrisma.submission.findFirst.mockResolvedValue({
      collection: { workflow: 'SIMPLE' },
      versions: [
        {
          id: 'v-new',
          date_created: '2026-05-02T00:00:00.000Z',
          date_modified: '2026-05-02T12:00:00.000Z',
          date_published: '2026-05-03T00:00:00.000Z',
          status: 'PUBLISHED',
          tags: ['v2'],
        },
        {
          id: 'v-old',
          date_created: '2026-05-01T00:00:00.000Z',
          date_modified: '2026-05-01T00:00:00.000Z',
          date_published: null,
          status: 'IN_REVIEW',
          tags: ['v1'],
        },
      ],
    });

    const result = await dbLoadSubmissionVersionsTimeline(ctx, 'sub-1');

    expect(result).toEqual([
      {
        id: 'v-new',
        date_created: '2026-05-02T00:00:00.000Z',
        date_modified: '2026-05-02T12:00:00.000Z',
        date_published: '2026-05-03T00:00:00.000Z',
        status: 'PUBLISHED',
        statusLabel: 'Published',
        statusTags: ['end'],
        tag: 'v2',
      },
      {
        id: 'v-old',
        date_created: '2026-05-01T00:00:00.000Z',
        date_modified: '2026-05-01T00:00:00.000Z',
        date_published: undefined,
        status: 'IN_REVIEW',
        statusLabel: 'In review',
        statusTags: undefined,
        tag: 'v1',
      },
    ]);
  });

  it('excludes DRAFT and INCOMPLETE versions from the timeline payload', async () => {
    mockPrisma.submission.findFirst.mockResolvedValue({
      collection: { workflow: 'SIMPLE' },
      versions: [
        {
          id: 'v-failed',
          date_created: '2026-07-10T00:00:00.000Z',
          date_modified: '2026-07-10T00:00:00.000Z',
          date_published: null,
          status: 'DEPOSIT_FAILED',
          tags: [],
        },
      ],
    });

    const result = await dbLoadSubmissionVersionsTimeline(ctx, 'sub-1');

    expect(result).toHaveLength(1);
    expect(result?.[0]?.id).toBe('v-failed');
    expect(mockPrisma.submission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          versions: expect.objectContaining({
            where: { status: { notIn: ['DRAFT', 'INCOMPLETE'] } },
          }),
        }),
      }),
    );
  });

  it('issues a single tenancy-scoped query with nested versions ordered desc', async () => {
    mockPrisma.submission.findFirst.mockResolvedValue({
      collection: { workflow: 'SIMPLE' },
      versions: [],
    });

    await dbLoadSubmissionVersionsTimeline(ctx, 'sub-1');

    expect(mockPrisma.submission.findFirst).toHaveBeenCalledTimes(1);
    expect(mockPrisma.submission.findFirst).toHaveBeenCalledWith({
      where: { id: 'sub-1', site_id: 'site-a' },
      select: {
        collection: { select: { workflow: true } },
        versions: {
          where: { status: { notIn: ['DRAFT', 'INCOMPLETE'] } },
          orderBy: { date_created: 'desc' },
          select: {
            id: true,
            date_created: true,
            date_modified: true,
            date_published: true,
            status: true,
            tags: true,
          },
        },
      },
    });
  });
});
