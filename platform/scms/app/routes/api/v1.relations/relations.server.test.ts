// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { works, links, formatSiteWorkDTO } = vi.hoisted(() => ({
  links: { externalWorksFor: vi.fn(), EXTERNAL_WORK_BUDGET_MS: 1500 },
  works: {
    dbFindWorkIdsByDoi: vi.fn(),
    dbGetRelationsOfIdentifier: vi.fn(),
    dbLatestPublicRowsForWorks: vi.fn(),
    publicWorkFormatter: vi.fn(),
  },
  formatSiteWorkDTO: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({ works, links }));

import { loadRelations } from './relations.server';

const PREPRINT = '10.0000/preprint.1';
/** What doi.org says about the preprint; nothing else has a record. */
const EXTERNAL = { title: 'A preprint', authors: [{ name: 'Ada Lovelace' }], doi: PREPRINT };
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
    // Only the identifiers it was asked for have a row, as the real cache lookup does.
    links.externalWorksFor.mockImplementation(
      async (ids: { type: string; value: string }[]) =>
        ({ value }: { value: string }) =>
          ids.some((id) => id.value === value) && value === PREPRINT ? EXTERNAL : null,
    );
    works.dbFindWorkIdsByDoi.mockResolvedValue([]);
    works.dbLatestPublicRowsForWorks.mockImplementation(async (ids: string[]) => {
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
    // Each row formatted for the site it is published on, as scms-server's formatter does.
    works.publicWorkFormatter.mockResolvedValue(
      ({ siteName, row }: { siteName: string; row: unknown }) =>
        formatSiteWorkDTO({ site: { name: siteName } }, row),
    );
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
    // A preprint we don't host comes with what doi.org says about it
    expect(dto).toEqual({
      doi: PREPRINT,
      external: EXTERNAL,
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
    // One formatter for the page, which loads each site once.
    expect(works.publicWorkFormatter).toHaveBeenCalledTimes(1);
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
    // A hosted DOI is a work, so only the identifier at the other end is looked up
    expect(dto).not.toHaveProperty('external');
    expect(links.externalWorksFor).toHaveBeenCalledWith([{ type: 'doi', value: PREPRINT }], {
      budgetMs: 1500,
    });
    expect(dto.items).toEqual([
      {
        relations: [{ type: 'hasReply', label: 'Replied to by' }],
        work: { id: 'w_response', site: 'test-site' },
      },
      {
        relations: [{ type: 'isReviewOf', label: 'Reviews' }],
        identifier: { type: 'doi', value: PREPRINT },
        external: EXTERNAL,
        links: { doi: `https://doi.org/${PREPRINT}` },
      },
    ]);
  });

  it('looks up no external record for a DOI nothing relates to', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([]);

    const dto = await loadRelations(ctx, '10.1234/made.up', ALL);

    // An arbitrary DOI must not mint a link-metadata row or a doi.org request
    expect(links.externalWorksFor).toHaveBeenCalledWith([], { budgetMs: 1500 });
    expect(dto).toMatchObject({ doi: '10.1234/made.up', external: null, items: [], total: 0 });
  });

  it('looks up no external record for a DOI whose only edges lead to non-public works', async () => {
    // A private site's review relates to the preprint; nothing in the response may
    // reveal the DOI is in the graph.
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_unpublished'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, ALL);

    expect(links.externalWorksFor).toHaveBeenCalledWith([], { budgetMs: 1500 });
    expect(dto).toMatchObject({ external: null, items: [], total: 0 });
  });

  it('still enriches a DOI whose visible edges the type filter excludes', async () => {
    works.dbGetRelationsOfIdentifier.mockResolvedValue([
      edge('isReviewOf', 'hasReview', 'to', 'w_review_1'),
    ]);

    const dto = await loadRelations(ctx, PREPRINT, { ...ALL, type: 'isReplyTo' });

    // items is empty for the filter, but the DOI's own record still comes along
    expect(dto.items).toHaveLength(0);
    expect(dto.external).toEqual(EXTERNAL);
    expect(links.externalWorksFor).toHaveBeenCalledWith([{ type: 'doi', value: PREPRINT }], {
      budgetMs: 1500,
    });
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
