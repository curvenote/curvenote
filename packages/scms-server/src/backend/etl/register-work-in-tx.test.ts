// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerWorkInTx } from './register-work.server.js';

const tx = {
  work: { create: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
  activity: { create: vi.fn() },
  submission: { findFirst: vi.fn(), update: vi.fn() },
  submissionVersion: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
};

const args = {
  auth: { userId: 'u_etl', systemRole: null },
  siteId: 's_test',
  collectionName: 'reviews',
  kindName: 'Review',
  input: {
    site: 'test-site',
    key: 'test-0d1e2f3a',
    cdn: 'https://cdn.test',
    cdn_key: '0d1e2f3a-0000-5000-8000-000000000000',
    contains: ['myst'],
    title: 'Review #1',
    work_metadata: { etl: { content_hash: 'sha256:abc' } },
  },
};

describe('registerWorkInTx', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('creates a work known only by its key, with no DOI, and its submission', async () => {
    tx.submission.findFirst.mockResolvedValue(null);

    const ids = await registerWorkInTx(tx as never, args);

    const created = tx.work.create.mock.calls[0][0].data;
    expect(created).toMatchObject({ key: 'test-0d1e2f3a', doi: null, contains: ['myst'] });
    expect(created.versions.create[0]).toMatchObject({
      doi: null,
      cdn: 'https://cdn.test/',
      cdn_key: '0d1e2f3a-0000-5000-8000-000000000000',
      metadata: { etl: { content_hash: 'sha256:abc' } },
    });
    const version = tx.submissionVersion.create.mock.calls[0][0].data;
    expect(version).toMatchObject({ status: 'PUBLISHED' });
    expect(version.submission.create).toMatchObject({
      kind: { connect: { name_site_id: { name: 'Review', site_id: 's_test' } } },
      collection: { connect: { name_site_id: { name: 'reviews', site_id: 's_test' } } },
    });
    expect(ids).toEqual({
      workId: created.id,
      workVersionId: created.versions.create[0].id,
      submissionVersionId: version.id,
    });
  });

  it('adds a version to an existing work, keeping its DOI, under its existing submission', async () => {
    tx.work.findUniqueOrThrow.mockResolvedValue({ contains: ['myst'] });
    tx.submission.findFirst.mockResolvedValue({ id: 'sub_1', date_published: null });

    const ids = await registerWorkInTx(tx as never, { ...args, existingWorkId: 'w_1' });

    expect(tx.work.create).not.toHaveBeenCalled();
    const update = tx.work.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'w_1' });
    expect(update.data.doi).toBeUndefined();
    expect(tx.submissionVersion.create.mock.calls[0][0].data.submission).toEqual({
      connect: { id: 'sub_1' },
    });
    expect(ids.workId).toBe('w_1');
    expect(ids.submissionVersionId).toBe(tx.submissionVersion.create.mock.calls[0][0].data.id);
  });
});
