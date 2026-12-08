// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { works, links } = vi.hoisted(() => ({
  links: { externalWorksFor: vi.fn(), EXTERNAL_WORK_BUDGET_MS: 1500 },
  works: {
    dbListRelationSubjects: vi.fn(),
    dbLatestPublicRowsForWorks: vi.fn(),
    publicWorkFormatter: vi.fn(),
  },
}));

vi.mock('@curvenote/scms-server', () => ({ works, links }));

import { loadRelationSubjects, type LoadRelationSubjectsOptions } from './subjects.server';

const ctx = { asApiUrl: (path: string) => `https://scms.test/v1${path}` } as never;
const QUERY: LoadRelationSubjectsOptions = {
  relation: 'hasReview',
  objectSite: 'test-site',
  sort: 'latest_desc',
  page: 0,
  limit: 10,
};
const PREPRINT = '10.0000/preprint.1';
/** What doi.org says about the preprint; nothing else has a record. */
const EXTERNAL = { title: 'A preprint', authors: [{ name: 'Ada Lovelace' }], doi: PREPRINT };
const relationsOf = (doi: string) =>
  `https://scms.test/v1/relations?doi=${encodeURIComponent(doi)}`;

describe('loadRelationSubjects', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    links.externalWorksFor.mockResolvedValue(({ value }: { value: string }) =>
      value === PREPRINT ? EXTERNAL : null,
    );
    works.dbLatestPublicRowsForWorks.mockImplementation(async (ids: string[]) => {
      const rows = new Map();
      for (const id of ids.filter((workId) => workId !== 'w_unpublished')) {
        rows.set(id, { siteName: 'journal', row: { id } });
      }
      return rows;
    });
    works.publicWorkFormatter.mockResolvedValue(
      ({ siteName, row }: { siteName: string; row: { id: string } }) => ({
        id: row.id,
        site: siteName,
        ...(row.id === 'w_article' ? { doi: '10.0000/Article.1' } : {}),
      }),
    );
  });

  it('lists identifier and work subjects with their count, latest date and relations link', async () => {
    works.dbListRelationSubjects.mockResolvedValue({
      items: [
        { identifier: { type: 'doi', value: PREPRINT }, count: 3, latest: '2026-02-01' },
        { workId: 'w_article', count: 1, latest: '2026-01-01' },
        { workId: 'w_no_doi', count: 2, latest: null },
      ],
      total: 3,
    });

    const dto = await loadRelationSubjects(ctx, QUERY);

    expect(works.dbListRelationSubjects).toHaveBeenCalledWith(QUERY);
    // One cache read for the page's identifiers, waiting a short budget for any it lacks
    expect(links.externalWorksFor).toHaveBeenCalledWith([{ type: 'doi', value: PREPRINT }], {
      budgetMs: 1500,
    });
    expect(dto).toEqual({
      items: [
        {
          identifier: { type: 'doi', value: PREPRINT },
          external: EXTERNAL,
          count: 3,
          latest: '2026-02-01',
          links: { relations: relationsOf(PREPRINT), doi: `https://doi.org/${PREPRINT}` },
        },
        {
          work: { id: 'w_article', site: 'journal', doi: '10.0000/Article.1' },
          count: 1,
          latest: '2026-01-01',
          links: {
            relations: relationsOf('10.0000/Article.1'),
            doi: 'https://doi.org/10.0000/Article.1',
          },
        },
        { work: { id: 'w_no_doi', site: 'journal' }, count: 2, latest: null, links: {} },
      ],
      total: 3,
      links: {
        self: 'https://scms.test/v1/relations/subjects?relation=hasReview&object_site=test-site&page=0&limit=10',
      },
    });
  });

  it('formats work subjects for the subject site when one is given', async () => {
    works.dbListRelationSubjects.mockResolvedValue({
      items: [{ workId: 'w_review', count: 1, latest: '2026-01-01' }],
      total: 1,
    });

    const dto = await loadRelationSubjects(ctx, {
      ...QUERY,
      relation: 'isReviewOf',
      objectSite: undefined,
      subjectSite: 'test-site',
    });

    expect(works.dbLatestPublicRowsForWorks).toHaveBeenCalledWith(['w_review'], {
      siteName: 'test-site',
    });
    expect(dto.links.self).toContain('subject_site=test-site');
    expect(dto.links.self).not.toContain('object_site');
  });

  it('drops a work subject that is no longer published', async () => {
    works.dbListRelationSubjects.mockResolvedValue({
      items: [{ workId: 'w_unpublished', count: 1, latest: '2026-01-01' }],
      total: 1,
    });

    const dto = await loadRelationSubjects(ctx, QUERY);

    expect(dto.items).toEqual([]);
  });

  it('links the next and previous pages, and names a non-default sort', async () => {
    works.dbListRelationSubjects.mockResolvedValue({
      items: [{ identifier: { type: 'doi', value: PREPRINT }, count: 1, latest: null }],
      total: 5,
    });

    const dto = await loadRelationSubjects(ctx, {
      ...QUERY,
      sort: 'latest_asc',
      page: 1,
      limit: 2,
    });

    expect(dto.total).toBe(5);
    expect(dto.links.self).toContain('sort=latest_asc');
    expect(dto.links.prev).toContain('page=0');
    expect(dto.links.next).toContain('page=2');
    expect(dto.links.next).toContain('limit=2');
  });
});
