/* eslint-disable import/no-extraneous-dependencies */
/**
 * Publish copies a version's folder from the private bucket to the public one, and unpublish
 * moves (or deletes) it back. They take the folder from the version's `cdn_key` and list it as
 * `<key>/`, so an object of another key that starts with the same characters is never copied,
 * moved or deleted.
 *
 * The handlers run for real up to their storage step, over an in-memory storage provider; the
 * step after it (`updateCdnOnWorkVersion`) stops the run.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { CreateJob } from '@curvenote/scms-core';
import { KnownBuckets } from '../../src/backend/storage/constants.server.js';
import type { StorageBackend } from '../../src/backend/storage/backend.server.js';
import type { Context } from '../../src/backend/context.server.js';

const STOP = new Error('stop after the storage step');

vi.mock('../../src/backend/jobs/handlers/db.server.js', () => ({
  dbStartJob: vi.fn(async () => ({})),
  dbUpdateJob: vi.fn(async () => ({})),
}));
vi.mock('../../src/backend/jobs/handlers/utils.server.js', () => ({
  validateSitePublishingScopes: vi.fn(async () => undefined),
  updateCdnOnWorkVersion: vi.fn(async () => {
    throw STOP;
  }),
}));
vi.mock('../../src/backend/jobs/handlers/cancelSubmissionVersionTransition.server.js', () => ({
  cancelSubmissionVersionTransitionOnJobFailure: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/jobs/liveDoi.server.js', () => ({
  assertLiveDoiAllowsUnpublish: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    submissionVersion: { findUniqueOrThrow: vi.fn(async () => ({ submission_id: 'sub-1' })) },
  })),
}));
vi.mock('../../src/backend/submission-assets.server.js', () => ({
  copySubmissionAssetsToPublic: vi.fn(async () => false),
  removeSubmissionAssetsFromPublic: vi.fn(async () => false),
  submissionHasPublishedVersion: vi.fn(async () => false),
}));

const { publishHandler } = await import('../../src/backend/jobs/handlers/publish.server.js');
const { unpublishHandler } = await import('../../src/backend/jobs/handlers/unpublish.server.js');

const store = new Map<string, Map<string, string>>();
const bucket = (name: string) => {
  if (!store.has(name)) store.set(name, new Map());
  return store.get(name)!;
};
const keys = (name: string) => [...bucket(name).keys()].sort();

const CDNS: Record<string, KnownBuckets> = {
  'https://prv.scms.test/': KnownBuckets.prv,
  'https://pub.scms.test/': KnownBuckets.pub,
};
const backend = {
  provider: {
    type: 'gcs',
    ensureBucket() {},
    async exists(b: string, k: string) {
      return bucket(b).has(k);
    },
    async listObjects(b: string, prefix: string, opts?: { maxResults?: number }) {
      const found = keys(b).filter((k) => k.startsWith(prefix));
      return opts?.maxResults ? found.slice(0, opts.maxResults) : found;
    },
    async copy(fb: string, fk: string, tb: string, tk: string) {
      bucket(tb).set(tk, bucket(fb).get(fk)!);
    },
    async move(fb: string, fk: string, tb: string, tk: string) {
      bucket(tb).set(tk, bucket(fb).get(fk)!);
      bucket(fb).delete(fk);
    },
    async delete(b: string, k: string) {
      bucket(b).delete(k);
    },
  },
  concurrency: 5,
  ensureConnection() {},
  knownBucketFromCDN: (cdn: string) => CDNS[cdn.endsWith('/') ? cdn : `${cdn}/`] ?? null,
  cdnFromKnownBucket: (b: KnownBuckets) =>
    Object.entries(CDNS).find(([, name]) => name === b)?.[0] ?? null,
} as unknown as StorageBackend;

const ctx = {} as Context;

function job(cdn: string, key: string): CreateJob {
  return {
    id: 'job-1',
    job_type: 'PUBLISH',
    payload: {
      site_id: '0190c3a4-0000-7000-8000-0000000000aa',
      user_id: 'user-1',
      submission_version_id: '0190c3a4-0000-7000-8000-0000000000bb',
      cdn,
      key,
    },
  } as unknown as CreateJob;
}

async function run(handler: typeof publishHandler, cdn: string, key: string) {
  await expect(handler(ctx, job(cdn, key), backend)).rejects.toBe(STOP);
}

const UUID = '0190c3a4-0000-7000-8000-00000000000a';
const OWN = [`${UUID}/index.html`, `${UUID}/public/fig1.png`];
const SIBLINGS = [`${UUID}0/index.html`, `${UUID}-copy/secret.pdf`, `${UUID}.files/secret.pdf`];

beforeEach(() => {
  store.clear();
});

describe('publish and unpublish move only the version’s own folder', () => {
  test('publish still works: a UUID-key version’s folder is copied to the public bucket', async () => {
    for (const k of OWN) bucket(KnownBuckets.prv).set(k, k);
    await run(publishHandler, 'https://prv.scms.test/', UUID);
    expect(keys(KnownBuckets.pub)).toEqual(OWN.slice().sort());
    expect(keys(KnownBuckets.prv)).toEqual(OWN.slice().sort());
  });

  test('publish copies no object of a sibling key that starts with the same characters', async () => {
    for (const k of [...OWN, ...SIBLINGS]) bucket(KnownBuckets.prv).set(k, k);
    await run(publishHandler, 'https://prv.scms.test/', UUID);
    expect(keys(KnownBuckets.pub)).toEqual(OWN.slice().sort());
  });

  test('publish of a key with no folder of its own fails, even when siblings start with it', async () => {
    for (const k of SIBLINGS) bucket(KnownBuckets.prv).set(k, k);
    await expect(
      publishHandler(ctx, job('https://prv.scms.test/', UUID), backend),
    ).rejects.toSatisfy((thrown) => thrown instanceof Response && thrown.status === 422);
    expect(keys(KnownBuckets.pub)).toEqual([]);
  });

  test('unpublish still works: the public folder moves back to the private bucket', async () => {
    for (const k of OWN) bucket(KnownBuckets.pub).set(k, k);
    await run(unpublishHandler, 'https://pub.scms.test/', UUID);
    expect(keys(KnownBuckets.pub)).toEqual([]);
    expect(keys(KnownBuckets.prv)).toEqual(OWN.slice().sort());
  });

  test('unpublish moves no public object of a sibling key to the private bucket', async () => {
    for (const k of [...OWN, ...SIBLINGS]) bucket(KnownBuckets.pub).set(k, k);
    await run(unpublishHandler, 'https://pub.scms.test/', UUID);
    expect(keys(KnownBuckets.pub)).toEqual(SIBLINGS.slice().sort());
    expect(keys(KnownBuckets.prv)).toEqual(OWN.slice().sort());
  });

  test('unpublish deletes no public object of a sibling key when a private copy exists', async () => {
    for (const k of [...OWN, ...SIBLINGS]) bucket(KnownBuckets.pub).set(k, k);
    for (const k of OWN) bucket(KnownBuckets.prv).set(k, k);
    await run(unpublishHandler, 'https://pub.scms.test/', UUID);
    expect(keys(KnownBuckets.pub)).toEqual(SIBLINGS.slice().sort());
  });

  test('an unpublish of a one-word key `static` leaves every public `static…` object alone', async () => {
    bucket(KnownBuckets.pub).set('static/site/a/logo.png', '1');
    bucket(KnownBuckets.pub).set('staticsite/x.png', '2');
    bucket(KnownBuckets.prv).set('static/keep.txt', '3');
    // `stat/` has no folder in either bucket, so the unpublish fails before any storage change
    await expect(
      unpublishHandler(ctx, job('https://pub.scms.test/', 'stat'), backend),
    ).rejects.toSatisfy((thrown) => thrown instanceof Response && thrown.status === 422);
    expect(keys(KnownBuckets.pub)).toEqual(['static/site/a/logo.png', 'staticsite/x.png']);
  });
});
