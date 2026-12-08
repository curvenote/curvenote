/* eslint-disable import/no-extraneous-dependencies */
/**
 * The link metadata cache (`links` in scms-server) against the real test database and pgmq: rows
 * written from doi.org's answers, when a row is fetched again, the budget an API response waits,
 * and the FETCH_LINK_METADATA jobs that fill it in the background. doi.org is never called: each
 * test passes its own `fetch`, or stubs the global one for a job.
 */
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { JobStatus, Prisma } from '@curvenote/scms-db';
import { uuidv7 } from 'uuidv7';
import {
  getPrismaClient,
  links,
  processJobMessage,
  type JobQueueMessage,
} from '@curvenote/scms-server';

const run = uuidv7().slice(-12);
let n = 0;
/** A DOI no other test or run uses. */
const freshKey = () => `doi:10.0000/lm.${run}.${(n += 1)}`;
const doiOf = (key: string) => key.slice('doi:'.length);
const CONFIG = links.linkMetadataConfig({});
const RECORD = { type: 'posted-content', title: 'A cached preprint', author: [{ literal: 'Ada' }] };

function answering(status: number, body: unknown = RECORD) {
  return vi.fn(
    async () => new Response(status === 200 ? JSON.stringify(body) : null, { status }),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

/** The FETCH_LINK_METADATA jobs whose payload names this key. */
async function jobsFor(key: string) {
  const prisma = await getPrismaClient();
  return prisma.$queryRaw<{ id: string; payload: { keys: string[] } }[]>(Prisma.sql`
    SELECT id, payload FROM "Job"
    WHERE job_type = 'FETCH_LINK_METADATA'
      AND (payload::jsonb -> 'keys') @> jsonb_build_array(${key}::text)
  `);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  const prisma = await getPrismaClient();
  const jobs = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM "Job" WHERE job_type = 'FETCH_LINK_METADATA' AND payload::text LIKE ${`%lm.${run}.%`}
  `);
  const ids = jobs.map((job) => job.id);
  await prisma.$queryRaw(
    Prisma.sql`SELECT pgmq.delete('job', msg_id) FROM pgmq.q_job WHERE message ->> 'job_id' = ANY(${ids})`,
  );
  await prisma.job.deleteMany({ where: { id: { in: ids } } });
  await prisma.linkMetadata.deleteMany({
    where: { key: { startsWith: `doi:10.0000/lm.${run}.` } },
  });
});

describe('fetchLinkMetadata', () => {
  test('writes what doi.org says, then reads it without asking again', async () => {
    const key = freshKey();
    const fetch = answering(200);

    const first = await links.fetchLinkMetadata([key], { fetch, config: CONFIG });
    expect(first.get(key)).toMatchObject({
      status: 'found',
      source: 'doi.org',
      data: RECORD,
      expires_at: null,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(`https://doi.org/${doiOf(key)}`);

    const again = await links.fetchLinkMetadata([key, key], { fetch, config: CONFIG });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(links.externalWorkOf(again.get(key))).toEqual({
      title: 'A cached preprint',
      authors: [{ name: 'Ada' }],
      doi: doiOf(key),
      type: 'posted-content',
    });
  });

  test('a DOI doi.org does not know is missing for a day, then asked about again', async () => {
    const key = freshKey();
    const missing = await links.fetchLinkMetadata([key], { fetch: answering(404), config: CONFIG });
    const row = missing.get(key)!;
    expect(row).toMatchObject({ status: 'missing', data: { reason: 'http', status: 404 } });
    const hours = (Date.parse(row.expires_at!) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23);
    expect(hours).toBeLessThanOrEqual(24);

    const prisma = await getPrismaClient();
    await prisma.linkMetadata.update({
      where: { key },
      data: { expires_at: new Date(Date.now() - 1000).toISOString() },
    });
    const later = await links.fetchLinkMetadata([key], { fetch: answering(200), config: CONFIG });
    expect(later.get(key)).toMatchObject({ status: 'found', data: RECORD });
  });

  test('a failed refetch of a found row keeps its data and only moves its expiry', async () => {
    const key = freshKey();
    const expiring = { ...CONFIG, ttlMinutes: { ...CONFIG.ttlMinutes, found: 60 } };
    await links.fetchLinkMetadata([key], { fetch: answering(200), config: expiring });
    const prisma = await getPrismaClient();
    await prisma.linkMetadata.update({
      where: { key },
      data: { expires_at: new Date(Date.now() - 1000).toISOString() },
    });
    const before = await prisma.linkMetadata.findUniqueOrThrow({ where: { key } });

    const rows = await links.fetchLinkMetadata([key], { fetch: answering(503), config: expiring });

    expect(rows.get(key)).toMatchObject({
      status: 'found',
      data: RECORD,
      fetched_at: before.fetched_at,
    });
    const minutes = (Date.parse(rows.get(key)!.expires_at!) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9);
    expect(minutes).toBeLessThanOrEqual(10);
  });

  test('a refused refetch of a found row keeps its data; a DOI gone from doi.org does not', async () => {
    const expiring = { ...CONFIG, ttlMinutes: { ...CONFIG.ttlMinutes, found: 60 } };
    const prisma = await getPrismaClient();
    const expire = (key: string) =>
      prisma.linkMetadata.update({
        where: { key },
        data: { expires_at: new Date(Date.now() - 1000).toISOString() },
      });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const refused = freshKey();
      await links.fetchLinkMetadata([refused], { fetch: answering(200), config: expiring });
      await expire(refused);
      const redirected = vi.fn(
        async () =>
          new Response(null, { status: 302, headers: { location: 'https://publisher.example/x' } }),
      ) as unknown as typeof fetch;
      const rows = await links.fetchLinkMetadata([refused], {
        fetch: redirected,
        config: expiring,
      });
      expect(rows.get(refused)).toMatchObject({ status: 'found', data: RECORD });

      const gone = freshKey();
      await links.fetchLinkMetadata([gone], { fetch: answering(200), config: expiring });
      await expire(gone);
      const after = await links.fetchLinkMetadata([gone], {
        fetch: answering(404),
        config: expiring,
      });
      expect(after.get(gone)).toMatchObject({
        status: 'missing',
        data: { reason: 'http', status: 404 },
      });
    } finally {
      warn.mockRestore();
    }
  });

  test('a failed fetch stores why in the row, and logs it with the DOI', async () => {
    const key = freshKey();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await links.fetchLinkMetadata([key], { fetch: answering(429), config: CONFIG });

      const prisma = await getPrismaClient();
      const row = await prisma.linkMetadata.findUniqueOrThrow({ where: { key } });
      expect(row).toMatchObject({
        status: 'failed',
        data: { reason: 'http', status: 429, elapsed_ms: expect.any(Number) },
      });
      expect(warn).toHaveBeenCalledWith(
        '[links] doi.org fetch failed',
        expect.objectContaining({ doi: doiOf(key), reason: 'http', status: 429 }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('with a budget, a DOI that is not back in time is left out and queued as a job', async () => {
    const key = freshKey();
    let answer: (response: Response) => void = () => {};
    const slow = vi.fn(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    ) as unknown as typeof fetch;

    // Always room: this is about the budget, not the request limit
    const rows = await links.fetchLinkMetadata([key], {
      fetch: slow,
      config: CONFIG,
      budgetMs: 50,
      limiter: { acquire: async () => true },
    });

    expect(rows.has(key)).toBe(false);
    expect(await jobsFor(key)).toHaveLength(1);
    // The fetch still finishes, and is written
    answer(new Response(JSON.stringify(RECORD), { status: 200 }));
    await vi.waitFor(async () => {
      const prisma = await getPrismaClient();
      expect(await prisma.linkMetadata.findUnique({ where: { key } })).toMatchObject({
        status: 'found',
      });
    });
  });
});

describe('the request limit', () => {
  const refusing = { acquire: vi.fn(async () => false) };

  test('a key the limit puts off is not fetched, nothing is written for it, and it is reported', async () => {
    const key = freshKey();
    const fetch = answering(200);
    const onDeferred = vi.fn();

    const rows = await links.fetchLinkMetadata([key], {
      fetch,
      config: CONFIG,
      limiter: refusing,
      onDeferred,
    });

    expect(rows.has(key)).toBe(false);
    expect(onDeferred).toHaveBeenCalledWith(key);
    expect(fetch).not.toHaveBeenCalled();
    const prisma = await getPrismaClient();
    await expect(prisma.linkMetadata.findUnique({ where: { key } })).resolves.toBeNull();
  });

  test('within a budget, a key the limit puts off is queued as a job', async () => {
    const key = freshKey();
    await links.fetchLinkMetadata([key], {
      fetch: answering(200),
      config: CONFIG,
      limiter: refusing,
      budgetMs: 1000,
    });
    expect(await jobsFor(key)).toHaveLength(1);
  });

  test('a running job can queue its own keys again, which another caller cannot', async () => {
    const key = freshKey();
    const [running] = (await links.queueLinkMetadata([key])).jobIds;

    await expect(links.queueLinkMetadata([key])).resolves.toMatchObject({ queued: 0 });
    const again = await links.queueLinkMetadata([key], { excludeJobId: running });

    expect(again.queued).toBe(1);
    expect(await jobsFor(key)).toHaveLength(2);
  });

  test('the shared limit, counted in Postgres, holds a second request to the next second', async () => {
    // A clock that moves only when the limiter sleeps, over the real RateLimitCounter
    let at = 1_000_000_200;
    const sleep = vi.fn(async (ms: number) => {
      at += ms;
    });
    const limiter = links.sharedRequestLimiter(`link-metadata:test.${run}`, 1, {
      now: () => at,
      sleep,
      jitter: () => 0,
    });

    await expect(limiter.acquire(at + 5000)).resolves.toBe(true);
    await expect(limiter.acquire(at + 5000)).resolves.toBe(true);

    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(800);
    const prisma = await getPrismaClient();
    await prisma.rateLimitCounter.deleteMany({ where: { key: `link-metadata:test.${run}` } });
  });
});

describe('queueLinkMetadata and FETCH_LINK_METADATA', () => {
  test('queues jobs of at most 50 keys for the keys with no current row, and none for the rest', async () => {
    const cached = freshKey();
    await links.fetchLinkMetadata([cached], { fetch: answering(200), config: CONFIG });
    const uncached = Array.from({ length: 51 }, freshKey);

    const { queued, jobIds } = await links.queueLinkMetadata([cached, ...uncached, 'doi:', 'x']);

    expect(queued).toBe(51);
    expect(jobIds).toHaveLength(2);
    expect(await jobsFor(cached)).toHaveLength(0);
    const prisma = await getPrismaClient();
    const jobs = await prisma.job.findMany({ where: { id: { in: jobIds } } });
    expect(jobs.map((job) => (job.payload as { keys: string[] }).keys.length).sort()).toEqual([
      1, 50,
    ]);
  });

  test('a key already in an unfinished job is not queued again', async () => {
    const key = freshKey();
    const first = await links.queueLinkMetadata([key]);
    const second = await links.queueLinkMetadata([key]);
    expect(first.queued).toBe(1);
    expect(second).toEqual({ queued: 0, jobIds: [] });
    expect(await jobsFor(key)).toHaveLength(1);
  });

  test('a queued job fetches its keys and completes with how many were found', async () => {
    const [found, missing] = [freshKey(), freshKey()];
    const { jobIds } = await links.queueLinkMetadata([found, missing]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith(doiOf(found))
          ? new Response(JSON.stringify(RECORD), { status: 200 })
          : new Response(null, { status: 404 }),
      ),
    );
    const prisma = await getPrismaClient();
    const [row] = await prisma.$queryRaw<{ msg_id: bigint; message: JobQueueMessage }[]>(
      Prisma.sql`SELECT msg_id, message FROM pgmq.q_job WHERE message ->> 'job_id' = ${jobIds[0]}`,
    );

    await processJobMessage(row.message, { deliveryCount: 1, messageId: String(row.msg_id) });

    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobIds[0] } });
    expect(job.status).toBe(JobStatus.COMPLETED);
    expect(job.results).toEqual({ found: 1, missing: 1, failed: 0, deferred: 0 });
    expect(await prisma.linkMetadata.findUnique({ where: { key: found } })).toMatchObject({
      status: 'found',
    });
  });
});
