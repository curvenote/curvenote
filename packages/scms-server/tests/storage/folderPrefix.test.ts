/* eslint-disable import/no-extraneous-dependencies */
/**
 * A storage folder is listed as `<key>/`, never as the bare key. Publish, unpublish, work
 * deletion and the submission asset sync list a key's folder and copy, move or delete what they
 * find, so only that folder's objects are touched, not those of another key that starts with the
 * same characters.
 *
 * The storage provider is an in-memory fake that, like GCS, S3 and Azure, matches a raw prefix.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { KnownBuckets } from '../../src/backend/storage/constants.server.js';
import { Folder } from '../../src/backend/storage/folder.server.js';
import type { StorageBackend } from '../../src/backend/storage/backend.server.js';

const store = new Map<string, Map<string, string>>();
const bucket = (name: string) => {
  if (!store.has(name)) store.set(name, new Map());
  return store.get(name)!;
};
const keys = (name: string) => [...bucket(name).keys()].sort();
const listed: string[] = [];

const provider = {
  type: 'gcs' as const,
  ensureBucket() {},
  async exists(b: string, k: string) {
    return bucket(b).has(k);
  },
  async listObjects(b: string, prefix: string, opts?: { maxResults?: number }) {
    listed.push(prefix);
    const found = keys(b).filter((k) => k.startsWith(prefix));
    return opts?.maxResults ? found.slice(0, opts.maxResults) : found;
  },
  async getMetadata(b: string, k: string) {
    return { md5Hash: bucket(b).get(k) };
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
};

const backend = {
  provider,
  concurrency: 5,
  ensureConnection: vi.fn(),
} as unknown as StorageBackend;

const KEY = 'Batch_01/10.1101/2024.05.01.12345';
const SIBLINGS = [
  'Batch_01/10.1101/2024.05.01.123456/index.html',
  'Batch_01/10.1101/2024.05.01.12345-other/index.html',
  'Batch_01/10.1101/2024.05.01.12345.v2',
];
const OWN = [`${KEY}/index.html`, `${KEY}/content/fig1.png`];

beforeEach(() => {
  store.clear();
  listed.length = 0;
  for (const k of [...OWN, ...SIBLINGS]) bucket(KnownBuckets.prv).set(k, k);
});

describe('a Folder lists `<key>/`, never the bare prefix', () => {
  for (const id of [KEY, `${KEY}/`]) {
    test(`${JSON.stringify(id)} lists only its own files (no sibling that shares the prefix)`, async () => {
      const folder = new Folder(backend, id, KnownBuckets.prv);
      expect(await folder.contents()).toEqual(OWN.slice().sort());
      expect((await folder.listFiles()).map((f) => f.id)).toEqual(OWN.slice().sort());
      expect(await folder.exists()).toBe(true);
      expect(listed.every((prefix) => prefix === `${KEY}/`)).toBe(true);
    });
  }

  test('a key with no folder of its own does not exist, even when a sibling starts with it', async () => {
    bucket(KnownBuckets.prv).clear();
    for (const k of SIBLINGS) bucket(KnownBuckets.prv).set(k, k);
    expect(await new Folder(backend, KEY, KnownBuckets.prv).exists()).toBe(false);
  });

  test('copy (publish) takes only the folder: a sibling-prefix object is not copied', async () => {
    await new Folder(backend, KEY, KnownBuckets.prv).copy({ bucket: KnownBuckets.pub, path: KEY });
    expect(keys(KnownBuckets.pub)).toEqual(OWN.slice().sort());
    expect(keys(KnownBuckets.prv)).toEqual([...OWN, ...SIBLINGS].sort());
  });

  test('move (unpublish) takes only the folder: a sibling-prefix object stays where it is', async () => {
    await new Folder(backend, KEY, KnownBuckets.prv).move({ bucket: KnownBuckets.pub, path: KEY });
    expect(keys(KnownBuckets.pub)).toEqual(OWN.slice().sort());
    expect(keys(KnownBuckets.prv)).toEqual(SIBLINGS.slice().sort());
  });

  test('delete (unpublish, work deletion) removes only the folder: a sibling-prefix object stays', async () => {
    await new Folder(backend, `${KEY}/`, KnownBuckets.prv).delete();
    expect(keys(KnownBuckets.prv)).toEqual(SIBLINGS.slice().sort());
  });

  test('a one-word key such as `static` or `0` takes nothing of `static…` or `0…`', async () => {
    bucket(KnownBuckets.pub).set('static/site/a/x.png', '1');
    bucket(KnownBuckets.pub).set('staticfiles/y.png', '2');
    bucket(KnownBuckets.pub).set('0190c3a4-0000-7000-8000-00000000000a/index.html', '3');
    await new Folder(backend, 'static0', KnownBuckets.pub).move({ bucket: KnownBuckets.prv });
    await new Folder(backend, '0', KnownBuckets.pub).move({ bucket: KnownBuckets.prv });
    expect(keys(KnownBuckets.pub)).toHaveLength(3);
  });

  test('copies keep their folder layout, with no doubled slash, for a key with regex characters', async () => {
    const odd = 'Batch_01/10.1002/(SICI)1+2';
    bucket(KnownBuckets.prv).set(`${odd}/index.html`, 'x');
    await new Folder(backend, odd, KnownBuckets.prv).copy({ bucket: KnownBuckets.pub });
    await new Folder(backend, `${KEY}/`, KnownBuckets.prv).copy({
      bucket: KnownBuckets.pub,
      path: `${KEY}/`,
    });
    expect(keys(KnownBuckets.pub)).toEqual([`${odd}/index.html`, ...OWN].sort());
  });

  test('the submission assets folder (`sub/<id>/`) is listed as given', async () => {
    bucket(KnownBuckets.prv).set('sub/s1/abc/a.png', 'a');
    bucket(KnownBuckets.prv).set('sub/s10/abc/b.png', 'b');
    const folder = new Folder(backend, 'sub/s1/', KnownBuckets.prv);
    expect(await folder.contents()).toEqual(['sub/s1/abc/a.png']);
  });
});
