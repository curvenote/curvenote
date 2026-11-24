// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { works, sites, dbLatestPublicRowsForWorks, formatSiteWorkDTO } = vi.hoisted(() => {
  const format = vi.fn();
  return {
    works: {
      dbFindWorkIdsByDoi: vi.fn(),
      dbGetRelationsOfIdentifier: vi.fn(),
    },
    sites: { dbGetSite: vi.fn(), works: { formatSiteWorkDTO: format } },
    dbLatestPublicRowsForWorks: vi.fn(),
    formatSiteWorkDTO: format,
  };
});

vi.mock('@curvenote/scms-server', () => ({
  works,
  sites,
  SiteContext: class {
    site: unknown;
    constructor(_ctx: unknown, site: unknown) {
      this.site = site;
    }
  },
}));
vi.mock('./db.server', () => ({ dbLatestPublicRowsForWorks }));

import { loadRelations } from './relations.server';

const PREPRINT = '10.0000/preprint.1';
const ctx = { asApiUrl: (path: string) => `https://scms.test/v1${path}` } as never;
const ALL = { page: 0, limit: 50 };

/** Works published on a public site: their site and publication date. */
const PUBLISHED: Record<string, { site: string; date: string }> = {
  w_review_1: { site: 'test-site', date: '2020-01-01' },
  w_review_2: { site: 'test-site', date: '2020-01-02' },
  w_response: { site: 'test-site', date: '2020-02-01' },
  w_article: { site: 'journal', date: '2019-06-01' },
};

/** An edge read from the DOI's end, with a work or an identifier at the other end. */
function edge(type: string, term: string, end: 'from' | 'to', other: string) {
  return {
    id: `r_${type}_${other}`,
    type,
    term,
    end,
    other: other.startsWith('10.')
      ? { identifier: { type: 'doi', value: other } }
      : { workId: other, workVersionId: `${other}_v1` },
  };
}

describe('loadRelations', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    works.dbFindWorkIdsByDoi.mockResolvedValue([]);
    dbLatestPublicRowsForWorks.mockImplementation(async (ids: string[]) => {
      const rows = new Map();
      for (const id of ids) {
        const published = PUBLISHED[id];
        if (!published) continue;
        rows.set(id, {
          siteName: published.site,
          row: { work_version: { work_id: id }, submission: { date_published: published.date } },
        });
      }
      return rows;
    });
    sites.dbGetSite.mockImplementation(async (name: string) => ({ name }));
    formatSiteWorkDTO.mockImplementation((siteCtx, row) => ({
      id: row.work_version.work_id,
      site: siteCtx.site.name,
    }));
  });

  it("lists a preprint's reviews and response, each with how it relates to the preprint", async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('references', 'isReferencedBy', 'to', 'w_response'),
      edge('isReviewOf', 'hasReview', 'to', 'w_review_2'),
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, ALL);

    expect(works.dbGetRelationsOfIdentifier).toHaveBeenCalledWith(
      { type: 'doi', value: PREPRINT },
      [],
    );
    const self = `https://scms.test/v1/relations?doi=${encodeURIComponent(PREPRINT)}`;
    expect(dto).toEqual({
      doi: PREPRINT,
      items: [
        {
          relations: [{ type: 'hasReview', label: 'Reviewed by' }],
          work: { id: 'w_review_1', site: 'test-site' },
        },
        {
          relations: [{ type: 'hasReview', label: 'Reviewed by' }],
          work: { id: 'w_review_2', site: 'test-site' },
        },
        {
          relations: [{ type: 'isReferencedBy', label: 'Referenced by' }],
          work: { id: 'w_response', site: 'test-site' },
        },
      ],
      total: 3,
      links: { self: `${self}&page=0&limit=50`, doi: `https://doi.org/${PREPRINT}` },
    });
    // Each site is loaded once for all its works.
    expect(sites.dbGetSite).toHaveBeenCalledTimes(1);
  });

  it('formats each work for the site it is published on', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
      edge('isVersionOf', 'hasVersion', 'to', 'w_article'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, ALL);

    expect(dto.items.map((item) => 'work' in item && item.work)).toEqual([
      { id: 'w_article', site: 'journal' },
      { id: 'w_review_1', site: 'test-site' },
    ]);
  });

  it('leaves out related works that are not published on a public site', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
      edge('isReviewOf', 'hasReview', 'to', 'w_unpublished'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, ALL);

    expect(dto.items).toHaveLength(1);
    expect(dto.total).toBe(1);
  });

  it("for a review's DOI, gives the review, then the reply to it and the preprint it reviews", async () => {
    works.dbFindWorkIdsByDoi.mockResolvedValue(['w_review_1']);
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'isReviewOf', 'from', PREPRINT),
      edge('isReplyTo', 'hasReply', 'to', 'w_response'),
    ]);

    const dto = await loadRelations(ctx, '10.0000/review.1', ALL);

    expect(works.dbGetRelationsOfIdentifier).toHaveBeenCalledWith(
      { type: 'doi', value: '10.0000/review.1' },
      ['w_review_1'],
    );
    expect(dto.work).toEqual({ id: 'w_review_1', site: 'test-site' });
    expect(dto.items).toEqual([
      {
        relations: [{ type: 'hasReply', label: 'Replied to by' }],
        work: { id: 'w_response', site: 'test-site' },
      },
      {
        relations: [{ type: 'isReviewOf', label: 'Reviews' }],
        identifier: { type: 'doi', value: PREPRINT },
        links: { doi: `https://doi.org/${PREPRINT}` },
      },
    ]);
  });

  it('does not read edges at a hosted work that is not published on a public site', async () => {
    works.dbFindWorkIdsByDoi.mockResolvedValue(['w_private']);
    works.dbGetRelationsOfIdentifier.mockResolvedValue([]);

    const dto = await loadRelations(ctx, '10.5555/private.1', ALL);

    expect(works.dbGetRelationsOfIdentifier).toHaveBeenCalledWith(
      { type: 'doi', value: '10.5555/private.1' },
      [],
    );
    expect(dto.work).toBeUndefined();
  });

  it('gathers every edge to the same work into one item', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
      edge('references', 'isReferencedBy', 'to', 'w_review_1'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, ALL);

    expect(dto.items).toEqual([
      {
        relations: [
          { type: 'hasReview', label: 'Reviewed by' },
          { type: 'isReferencedBy', label: 'Referenced by' },
        ],
        work: { id: 'w_review_1', site: 'test-site' },
      },
    ]);
  });

  it('filters by relation term, given forward or inverse', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
      edge('references', 'isReferencedBy', 'to', 'w_response'),
    ]);

    for (const type of ['hasReview', 'isReviewOf']) {
      const dto = await loadRelations(ctx, PREPRINT, { ...ALL, type });
      expect(dto.items.map((item) => 'work' in item && item.work.id)).toEqual(['w_review_1']);
      expect(dto.links.self).toContain(`type=${type}`);
    }
  });

  it('pages through the items, formatting only the page', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
      edge('isReviewOf', 'hasReview', 'to', 'w_review_2'),
      edge('references', 'isReferencedBy', 'to', 'w_response'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, { page: 1, limit: 2 });

    expect(dto.items.map((item) => 'work' in item && item.work.id)).toEqual(['w_response']);
    expect(dto.total).toBe(3);
    expect(formatSiteWorkDTO).toHaveBeenCalledTimes(1);
    expect(dto.links.prev).toContain('page=0');
    expect(dto.links.prev).toContain('limit=2');
    expect(dto.links.next).toBeUndefined();
  });
});
