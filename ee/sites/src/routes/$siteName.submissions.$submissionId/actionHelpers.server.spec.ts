// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContextWithUser } from '@curvenote/scms-server';
import { getPrismaClient, userHasSiteScope } from '@curvenote/scms-server';
import { dbAddKindToCollection } from '../../backend/collectionKinds.db.server.js';
import {
  actionAddSlug,
  actionDeleteSlug,
  actionSetCollection,
  actionSetKind,
  actionSetPrimarySlug,
  actionUpdateDatePublished,
} from './actionHelpers.server.js';

vi.mock('@curvenote/scms-server', () => ({
  getPrismaClient: vi.fn(),
  userHasSiteScope: vi.fn(),
}));

vi.mock('../../backend/collectionKinds.db.server.js', () => ({
  dbAddKindToCollection: vi.fn(),
}));

const SUBMISSION_ID = 'submission-1';
const COLLECTION_ID = '0198a1b2-0000-7000-8000-000000000001';
const RESEARCH_ID = '0198a1b2-0000-7000-8000-000000000003';
const POST_ID = '0198a1b2-0000-7000-8000-000000000002';

const ctx = {
  site: { id: 'site-a', name: 'science' },
  user: { id: 'user-1' },
  trackEvent: vi.fn(),
  analytics: { flush: vi.fn() },
} as unknown as SiteContextWithUser;

type Rejection = { data: { error: string }; init?: { status: number } };

function formWith(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

const inArticles = { collections: [{ id: 'kic-1' }] };
const notInArticles = { collections: [] };

describe('actionSetKind', () => {
  const tx = { submission: { update: vi.fn() } };
  const prisma = {
    submissionKind: { findFirst: vi.fn() },
    $transaction: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPrismaClient).mockResolvedValue(prisma as never);
    prisma.submissionKind.findFirst.mockResolvedValue(inArticles);
    prisma.$transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
    tx.submission.update.mockResolvedValue({ kind: { id: POST_ID, name: 'Post' } });
    vi.mocked(userHasSiteScope).mockReturnValue(true);
  });

  it('refuses a kind of another site and writes nothing', async () => {
    prisma.submissionKind.findFirst.mockResolvedValue(null);
    const form = formWith({ kind_id: POST_ID, collection_id: COLLECTION_ID });
    const result = (await actionSetKind(ctx, SUBMISSION_ID, form)) as Rejection;
    expect(prisma.submissionKind.findFirst).toHaveBeenCalledWith({
      where: { id: POST_ID, site_id: 'site-a' },
      select: { collections: { where: { collection_id: COLLECTION_ID }, select: { id: true } } },
    });
    expect(result.init?.status).toBe(404);
    expect(result.data).toEqual({ error: 'Submission kind not found.' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('changes the kind only while the submission is still in the collection of the site', async () => {
    const form = formWith({ kind_id: POST_ID, collection_id: COLLECTION_ID });
    const result = await actionSetKind(ctx, SUBMISSION_ID, form);
    expect(tx.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: SUBMISSION_ID, site_id: 'site-a', collection_id: COLLECTION_ID },
        data: expect.objectContaining({ kind_id: POST_ID }),
      }),
    );
    expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
    expect(result).toEqual({ kindName: 'Post', kindId: POST_ID });
  });

  describe('allowing the kind in the collection', () => {
    const allowForm = formWith({
      kind_id: RESEARCH_ID,
      collection_id: COLLECTION_ID,
      allow_in_collection: 'true',
    });

    beforeEach(() => {
      prisma.submissionKind.findFirst.mockResolvedValue(notInArticles);
      tx.submission.update.mockResolvedValue({
        kind: { id: RESEARCH_ID, name: 'Research Article' },
      });
    });

    it('adds the kind to the collection and updates the submission in one transaction', async () => {
      const result = await actionSetKind(ctx, SUBMISSION_ID, allowForm);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(vi.mocked(dbAddKindToCollection)).toHaveBeenCalledWith(tx, {
        kindId: RESEARCH_ID,
        collectionId: COLLECTION_ID,
        userId: 'user-1',
      });
      expect(result).toEqual({ kindName: 'Research Article', kindId: RESEARCH_ID });
    });

    it('answers 409 and allows nothing when the submission is no longer in that collection', async () => {
      tx.submission.update.mockRejectedValue(
        Object.assign(new Error('not found'), { code: 'P2025' }),
      );
      const result = (await actionSetKind(ctx, SUBMISSION_ID, allowForm)) as Rejection;
      expect(result.init?.status).toBe(409);
      expect(result.data).toEqual({
        error: 'This submission moved to another collection. Reload the page and try again.',
      });
      expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
      expect(ctx.trackEvent).not.toHaveBeenCalled();
    });

    it('does not add a kind the collection already allows, even when asked to', async () => {
      prisma.submissionKind.findFirst.mockResolvedValue(inArticles);
      await actionSetKind(ctx, SUBMISSION_ID, allowForm);
      expect(vi.mocked(dbAddKindToCollection)).not.toHaveBeenCalled();
      expect(tx.submission.update).toHaveBeenCalledTimes(1);
    });

    it('refuses without permission to update collections and writes nothing', async () => {
      vi.mocked(userHasSiteScope).mockReturnValue(false);
      const result = (await actionSetKind(ctx, SUBMISSION_ID, allowForm)) as Rejection;
      expect(result.init?.status).toBe(403);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});

/**
 * The slug, collection and publication-date actions act only on the submission in the URL, on the
 * site in the URL. A form id that names another submission or site is refused as not found (404),
 * and an id only the form can carry (a slug, a collection) must belong to that submission or site.
 */
describe('submission detail actions are bound to the URL', () => {
  const SUB = '0198a1b2-0000-7000-8000-0000000000a1';
  const OTHER_SUB = '0198a1b2-0000-7000-8000-0000000000b1';
  const OTHER_SITE_ID = '0198a1b2-0000-7000-8000-0000000000b0';
  const SLUG = '0198a1b2-0000-7000-8000-0000000000a2';
  const OTHER_SLUG = '0198a1b2-0000-7000-8000-0000000000b2';
  const COLLECTION = '0198a1b2-0000-7000-8000-0000000000a3';
  const OTHER_COLLECTION = '0198a1b2-0000-7000-8000-0000000000b3';

  type Row = Record<string, any>;
  const tables: Record<string, Row[]> = { slug: [], collection: [], submission: [] };

  /** A prisma `where` of plain equalities, matched against the in-memory rows. */
  function matches(row: Row, where: Row | undefined) {
    if (!where) return false;
    return Object.entries(where).every(([key, value]) =>
      value !== null && typeof value === 'object' ? true : row[key] === value,
    );
  }
  const find = (table: string) =>
    vi.fn(
      async ({ where }: { where: Row }) => tables[table].find((r) => matches(r, where)) ?? null,
    );

  const tx = {
    slug: {
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(async () => []),
    },
    submission: { update: vi.fn(async () => ({ date_published: '2026-11-01' })) },
    activity: { create: vi.fn() },
  };
  const prisma = {
    slug: { findUnique: find('slug'), findFirst: find('slug'), findMany: vi.fn(async () => []) },
    collection: { findUnique: find('collection'), findFirst: find('collection') },
    submission: {
      findUnique: find('submission'),
      findFirst: find('submission'),
      update: vi.fn(async () => ({ collection: { id: COLLECTION, name: 'articles' } })),
    },
    work: { findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  };

  const args = {
    params: { siteName: 'science', submissionId: SUB },
    request: new Request(`http://localhost/app/sites/science/submissions/${SUB}?index`, {
      method: 'POST',
    }),
  } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPrismaClient).mockResolvedValue(prisma as never);
    tables.slug = [
      { id: SLUG, slug: 'my-slug', submission_id: SUB, site_id: 'site-a', primary: true },
      { id: OTHER_SLUG, slug: 'their-slug', submission_id: OTHER_SUB, site_id: OTHER_SITE_ID },
    ];
    tables.collection = [
      { id: COLLECTION, site_id: 'site-a', kindsInCollection: [] },
      { id: OTHER_COLLECTION, site_id: OTHER_SITE_ID, kindsInCollection: [] },
    ];
    tables.submission = [
      { id: SUB, site_id: 'site-a' },
      { id: OTHER_SUB, site_id: OTHER_SITE_ID },
    ];
  });

  describe('slugs', () => {
    it('slug-set-primary refuses a slug of another submission', async () => {
      const result = (await actionSetPrimarySlug(
        ctx,
        args,
        formWith({ slug_id: OTHER_SLUG }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('slug-set-primary sets a slug of this submission', async () => {
      await actionSetPrimarySlug(ctx, args, formWith({ slug_id: SLUG }));
      expect(tx.slug.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: SLUG } }));
    });

    it('slug-remove refuses a slug of another submission', async () => {
      const result = (await actionDeleteSlug(
        ctx,
        args,
        formWith({ slug_id: OTHER_SLUG }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(tx.slug.delete).not.toHaveBeenCalled();
    });

    it("removing the primary slug makes another of this submission's slugs primary, never another submission's", async () => {
      tx.slug.findFirst.mockResolvedValue({ id: 'slug-next' });
      await actionDeleteSlug(ctx, args, formWith({ slug_id: SLUG }));
      expect(tx.slug.delete).toHaveBeenCalledWith(expect.objectContaining({ where: { id: SLUG } }));
      expect(tx.slug.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ submission_id: SUB }) }),
      );
    });

    it('slug-add refuses a form site_id for another site', async () => {
      const result = (await actionAddSlug(
        ctx,
        args,
        formWith({ slug: 'hijacked-slug', submission_id: SUB, site_id: OTHER_SITE_ID }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('slug-add refuses a form submission_id that differs from the URL', async () => {
      const result = (await actionAddSlug(
        ctx,
        args,
        formWith({ slug: 'hijacked-slug', submission_id: OTHER_SUB, site_id: 'site-a' }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('slug-add adds the slug to the URL submission on the URL site (site staff still works)', async () => {
      await actionAddSlug(
        ctx,
        args,
        formWith({ slug: 'a-new-slug', submission_id: SUB, site_id: 'site-a' }),
      );
      expect(tx.slug.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            slug: 'a-new-slug',
            submission: { connect: { id: SUB } },
            site: { connect: { id: 'site-a' } },
          }),
        }),
      );
      expect(tx.slug.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ submission_id: SUB }) }),
      );
    });
  });

  describe('collection', () => {
    it('set-collection refuses a collection of another site', async () => {
      const result = (await actionSetCollection(
        ctx,
        args,
        formWith({ submission_id: SUB, collection_id: OTHER_COLLECTION }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.submission.update).not.toHaveBeenCalled();
    });

    it('set-collection refuses a form submission_id that differs from the URL', async () => {
      const result = (await actionSetCollection(
        ctx,
        args,
        formWith({ submission_id: OTHER_SUB, collection_id: COLLECTION }),
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.submission.update).not.toHaveBeenCalled();
    });

    it('set-collection moves the URL submission, on the URL site, to a collection of the site', async () => {
      const result = await actionSetCollection(
        ctx,
        args,
        formWith({ submission_id: SUB, collection_id: COLLECTION }),
      );
      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: SUB, site_id: 'site-a' },
          data: expect.objectContaining({ collection_id: COLLECTION }),
        }),
      );
      expect(result).toEqual({ collection: { id: COLLECTION, name: 'articles' } });
    });
  });

  describe('publication date', () => {
    it('set-date-published refuses a form submission_id that differs from the URL', async () => {
      const result = (await actionUpdateDatePublished(
        ctx,
        args,
        formWith({ submission_id: OTHER_SUB, date_published: '2026-11-01' }),
        'user-1',
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('set-date-published refuses a URL submission of another site', async () => {
      tables.submission = [{ id: SUB, site_id: OTHER_SITE_ID }];
      const result = (await actionUpdateDatePublished(
        ctx,
        args,
        formWith({ submission_id: SUB, date_published: '2026-11-01' }),
        'user-1',
      )) as Rejection;
      expect(result.init?.status).toBe(404);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('set-date-published dates the URL submission (site staff still works)', async () => {
      const result = await actionUpdateDatePublished(
        ctx,
        args,
        formWith({ submission_id: SUB, date_published: '2026-11-01' }),
        'user-1',
      );
      expect(tx.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: SUB },
          data: expect.objectContaining({ date_published: '2026-11-01' }),
        }),
      );
      expect(tx.activity.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ submission: { connect: { id: SUB } } }),
        }),
      );
      expect(result).toEqual({ date_published: '2026-11-01' });
    });
  });
});
