// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as LinkMetadata from '../../src/backend/loaders/links/metadata.server.js';

const { fetchLinkMetadata, queueLinkMetadata, dbUpdateJob } = vi.hoisted(() => ({
  fetchLinkMetadata: vi.fn(),
  queueLinkMetadata: vi.fn(),
  dbUpdateJob: vi.fn(async (id: string, data: unknown) => ({ id, ...(data as object) })),
}));

vi.mock('../../src/backend/loaders/links/metadata.server.js', async (importOriginal) => ({
  ...(await importOriginal<typeof LinkMetadata>()),
  fetchLinkMetadata,
  queueLinkMetadata,
}));
vi.mock('../../src/backend/jobs/handlers/db.server.js', () => ({ dbUpdateJob }));

const { fetchLinkMetadataHandler } =
  await import('../../src/backend/jobs/handlers/fetch-link-metadata.server.js');

const row = (key: string, status: 'found' | 'missing' | 'failed') => ({
  key,
  source: 'doi.org',
  status,
  data: status === 'found' ? { title: 'T' } : null,
  fetched_at: new Date().toISOString(),
  expires_at: status === 'found' ? null : new Date(Date.now() + 60_000).toISOString(),
});
const job = (keys: string[]) => ({
  id: 'job-1',
  job_type: 'FETCH_LINK_METADATA',
  payload: { keys },
  invoked_by_id: 'u_etl',
});

describe('FETCH_LINK_METADATA', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queueLinkMetadata.mockResolvedValue({ queued: 1, jobIds: ['job-2'] });
  });

  /** What fetchLinkMetadata does: the rows it has, and a call for each key the limit put off. */
  const fetched = (rows: [string, ReturnType<typeof row>][], putOff: string[] = []) =>
    fetchLinkMetadata.mockImplementation(
      async (_keys: string[], opts: { onDeferred?: (key: string) => void }) => {
        for (const key of putOff) opts.onDeferred?.(key);
        return new Map(rows);
      },
    );

  it('completes with what it found, and queues again what the request limit put off', async () => {
    fetched(
      [
        ['doi:10.1/a', row('doi:10.1/a', 'found')],
        ['doi:10.1/b', row('doi:10.1/b', 'missing')],
      ],
      ['doi:10.1/c'],
    );

    await fetchLinkMetadataHandler({} as never, job(['doi:10.1/a', 'doi:10.1/b', 'doi:10.1/c']));

    expect(queueLinkMetadata).toHaveBeenCalledWith(['doi:10.1/c'], {
      invokedById: 'u_etl',
      excludeJobId: 'job-1',
    });
    expect(dbUpdateJob).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({
        status: 'COMPLETED',
        results: { found: 1, missing: 1, failed: 0, deferred: 1 },
      }),
    );
  });

  it('counts a key whose fetch or write threw as failed, and does not queue it again', async () => {
    // Left out of the rows, but not put off: fetchLinkMetadata caught an error for it
    fetched([['doi:10.1/a', row('doi:10.1/a', 'found')]]);

    await fetchLinkMetadataHandler({} as never, job(['doi:10.1/a', 'doi:10.1/b']));

    expect(queueLinkMetadata).not.toHaveBeenCalled();
    expect(dbUpdateJob.mock.calls[0][1]).toMatchObject({
      results: { found: 1, missing: 0, failed: 1, deferred: 0 },
    });
  });

  it('counts a key put off with an old row as deferred, not as what it was', async () => {
    const stale = { ...row('doi:10.1/a', 'failed'), expires_at: '2020-01-01T00:00:00.000Z' };
    fetched([['doi:10.1/a', stale]], ['doi:10.1/a']);

    await fetchLinkMetadataHandler({} as never, job(['doi:10.1/a']));

    expect(queueLinkMetadata).toHaveBeenCalledWith(['doi:10.1/a'], expect.anything());
    expect(dbUpdateJob.mock.calls[0][1]).toMatchObject({
      results: { found: 0, missing: 0, failed: 0, deferred: 1 },
    });
  });

  it('queues nothing when every key was fetched', async () => {
    fetched([['doi:10.1/a', row('doi:10.1/a', 'failed')]]);

    await fetchLinkMetadataHandler({} as never, job(['doi:10.1/a']));

    expect(queueLinkMetadata).not.toHaveBeenCalled();
    expect(dbUpdateJob.mock.calls[0][1]).toMatchObject({
      status: 'COMPLETED',
      results: { found: 0, missing: 0, failed: 1, deferred: 0 },
    });
  });

  it('still completes when the deferred keys cannot be queued', async () => {
    fetched([], ['doi:10.1/a']);
    queueLinkMetadata.mockRejectedValue(new Error('queue down'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await fetchLinkMetadataHandler({} as never, job(['doi:10.1/a']));

    expect(dbUpdateJob.mock.calls[0][1]).toMatchObject({ status: 'COMPLETED' });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
