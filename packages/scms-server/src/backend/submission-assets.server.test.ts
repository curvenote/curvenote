// eslint-disable-next-line import/no-extraneous-dependencies
import { createHash } from 'crypto';
// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from './context.server.js';
import type { StorageBackend } from './storage/backend.server.js';

/** Buckets in memory: bucket → key → contents. */
const store = new Map<string, Map<string, string>>();
const bucket = (name: string) => {
  if (!store.has(name)) store.set(name, new Map());
  return store.get(name)!;
};
const keys = (name: string) => [...bucket(name).keys()].sort();
const md5Hex = (content: string) => createHash('md5').update(content).digest('hex');
/** Content types the fake provider reports per `bucket/key` (empty = none recorded). */
const metas = new Map<string, string>();
const provider = {
  type: 'gcs' as 'gcs' | 's3',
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
  async delete(b: string, k: string) {
    bucket(b).delete(k);
  },
  async download(b: string, k: string) {
    return Buffer.from(bucket(b).get(k)!);
  },
  async getMetadata(b: string, k: string) {
    const content = bucket(b).get(k)!;
    return {
      name: k,
      size: Buffer.byteLength(content),
      etag: `"${md5Hex(content)}"`,
      md5Hash: '',
      contentType: metas.get(`${b}/${k}`) ?? '',
      bucket: b,
      metadata: {},
    };
  },
  async signReadUrl(b: string, k: string) {
    return `signed://${b}/${k}`;
  },
  async createReadStream(b: string, k: string) {
    const { Readable } = await import('stream');
    return Readable.from([Buffer.from(bucket(b).get(k)!)]);
  },
  async setMetadata(b: string, k: string, md: { contentType?: string }) {
    if (md.contentType !== undefined) metas.set(`${b}/${k}`, md.contentType);
    return this.getMetadata(b, k);
  },
};

vi.mock('./storage/backend.server.js', () => ({
  StorageBackend: class {
    provider = provider;
    concurrency = 5;
    expiry = { read: 60 };
    ensureConnection() {}
  },
}));

const mockPublishedCount = vi.fn();
vi.mock('./prisma.server.js', () => ({
  getPrismaClient: async () => ({
    submissionVersion: { count: (...args: unknown[]) => mockPublishedCount(...args) },
  }),
}));

const {
  copySubmissionAssetsToPublic,
  deleteSubmissionAssets,
  isSubmissionAssetPath,
  privateSubmissionAssetUrl,
  readSubmissionAsset,
  removeSubmissionAsset,
  removeSubmissionAssetsFromPublic,
  storeSubmissionAsset,
  submissionAssetPath,
  submissionAssetsPrefix,
  submissionAssetUrl,
  syncSubmissionAssets,
} = await import('./submission-assets.server.js');
const { StorageBackend: FakeBackend } = await import('./storage/backend.server.js');

const ctx = {
  user: { id: 'user-1' },
  $config: {
    api: {
      knownBucketInfoMap: {
        pub: { cdn: 'https://pub.example.org' },
        prv: { cdn: 'https://prv.example.org/' },
      },
      privateCDNSigningInfo: {
        'prv.example.org': { keyName: 'prv-key', key: Buffer.from('secret').toString('base64') },
      },
    },
  },
} as unknown as Context;

const backend = () => new (FakeBackend as any)() as StorageBackend;
const thumb = 'sub/s1/abc/thumbnail.png';
const banner = 'sub/s1/def/banner.png';

beforeEach(() => {
  store.clear();
  metas.clear();
  provider.type = 'gcs';
  mockPublishedCount.mockReset();
  bucket('hashstore').set('user-1/abc', 'THUMB');
  bucket('hashstore').set('user-1/def', 'BANNER');
});

describe('submission asset paths', () => {
  it('keeps everything for a submission under sub/<submissionId>/', () => {
    expect(submissionAssetsPrefix('s1')).toBe('sub/s1/');
    expect(submissionAssetPath('s1', 'abc', 'thumbnail.png')).toBe(thumb);
  });

  it('takes only paths under this submission’s prefix', () => {
    expect(isSubmissionAssetPath(thumb, 's1')).toBe(true);
    expect(isSubmissionAssetPath('sub/s10/abc/thumbnail.png', 's1')).toBe(false);
    expect(isSubmissionAssetPath('sub/s1/', 's1')).toBe(false);
    expect(isSubmissionAssetPath('sub/s1/../s2/abc/thumbnail.png', 's1')).toBe(false);
    expect(isSubmissionAssetPath('https://pub.example.org/sub/s1/abc/a.png', 's1')).toBe(false);
  });
});

describe('submissionAssetUrl', () => {
  it('gives a published version’s readers the public CDN, unsigned', () => {
    expect(submissionAssetUrl(ctx, 's1', thumb, { published: true })).toBe(
      'https://pub.example.org/sub/s1/abc/thumbnail.png',
    );
  });

  it('signs the private CDN for the submission’s whole prefix otherwise', () => {
    const url = new URL(submissionAssetUrl(ctx, 's1', thumb, { published: false }));
    expect(`${url.origin}${url.pathname}`).toBe('https://prv.example.org/sub/s1/abc/thumbnail.png');
    const prefix = Buffer.from(url.searchParams.get('URLPrefix')!, 'base64url').toString();
    expect(prefix).toBe('https://prv.example.org/sub/s1/');
    expect(url.searchParams.get('KeyName')).toBe('prv-key');
    expect(url.searchParams.get('Signature')).toBeTruthy();
  });
});

describe('privateSubmissionAssetUrl', () => {
  it('uses the signed private CDN on Google Cloud', async () => {
    const url = await privateSubmissionAssetUrl(ctx, 's1', thumb);
    expect(url).toMatch(/^https:\/\/prv\.example\.org\/sub\/s1\/abc\/thumbnail\.png\?URLPrefix=/);
  });

  it('uses the provider’s signed read URL on other storage', async () => {
    provider.type = 's3';
    bucket('prv').set(thumb, 'THUMB');
    expect(await privateSubmissionAssetUrl(ctx, 's1', thumb)).toBe(`signed://prv/${thumb}`);
    expect(await privateSubmissionAssetUrl(ctx, 's1', banner)).toBeUndefined();
  });
});

describe('storeSubmissionAsset', () => {
  const THUMB_MD5 = md5Hex('THUMB');
  const thumbPath = `sub/s1/${THUMB_MD5}/thumbnail.png`;
  const info = {
    md5: THUMB_MD5,
    name: 'thumbnail.png',
    size: 5,
    content_type: 'image/png',
  };
  // The staged object sits at <user id>/<declared md5>: seed it under the declared digest.
  const stage = (md5: string, content = 'THUMB') =>
    bucket('hashstore').set(`user-1/${md5}`, content);

  it('stores a staged image in the private bucket only, while nothing is published', async () => {
    stage(THUMB_MD5);
    mockPublishedCount.mockResolvedValue(0);
    const path = await storeSubmissionAsset(ctx, 's1', info);
    expect(path).toBe(thumbPath);
    expect(keys('prv')).toEqual([thumbPath]);
    expect(keys('pub')).toEqual([]);
    expect(Buffer.from(await readSubmissionAsset(ctx, thumbPath)).toString()).toBe('THUMB');
  });

  it('also stores it in the public bucket while a version is published', async () => {
    stage(THUMB_MD5);
    mockPublishedCount.mockResolvedValue(1);
    await storeSubmissionAsset(ctx, 's1', info);
    expect(keys('prv')).toEqual([thumbPath]);
    expect(keys('pub')).toEqual([thumbPath]);
  });

  it('verifies the staged object against the declared md5, size and content type', async () => {
    // the stored bytes don't match what the caller declared
    mockPublishedCount.mockResolvedValue(0);
    const wrongMd5 = 'a'.repeat(32);
    // Bytes filed under a false digest
    stage(wrongMd5);
    await expect(storeSubmissionAsset(ctx, 's1', { ...info, md5: wrongMd5 })).rejects.toMatchObject(
      { status: 422 },
    );
    // A bigger upload than declared
    stage(THUMB_MD5);
    await expect(storeSubmissionAsset(ctx, 's1', { ...info, size: 100 })).rejects.toMatchObject({
      status: 422,
    });
    // A different stored type than declared is not a mismatch: the declared type is applied to
    // the stored copy (the bytes are what the digest binds)
    stage(THUMB_MD5);
    metas.set(`hashstore/user-1/${THUMB_MD5}`, 'image/png');
    const path = await storeSubmissionAsset(ctx, 's1', { ...info, content_type: 'image/webp' });
    expect(metas.get(`prv/${path}`)).toBe('image/webp');
    bucket('prv').clear();

    // A mismatching staged object is dropped, and nothing it stored is left behind
    expect(bucket('hashstore').has(`user-1/${wrongMd5}`)).toBe(false);
    expect(keys('prv')).toEqual([]);
    expect(keys('pub')).toEqual([]);
  });

  it('rejects a staged object that is not there', async () => {
    await expect(storeSubmissionAsset(ctx, 's1', info)).rejects.toMatchObject({ status: 422 });
  });

  it('stores even when the staged object cannot be re-read after the copy', async () => {
    // The staged object's state after the intermediate copy is irrelevant: the
    // intermediate — already holding the bytes — is what is verified before anything
    // lands at the destination
    mockPublishedCount.mockResolvedValue(0);
    const realCopy = provider.copy;
    provider.copy = async (fb, fk, tb, tk) => {
      await realCopy(fb, fk, tb, tk);
      bucket(fb).delete(fk);
    };
    try {
      stage(THUMB_MD5);
      const path = await storeSubmissionAsset(ctx, 's1', info);
      expect(path).toBe(thumbPath);
      expect(keys('prv')).toEqual([thumbPath]);
    } finally {
      provider.copy = realCopy;
    }
  });

  it('fails without touching a live key when the staged bytes are swapped mid-request', async () => {
    // The destination was already live: a staged object re-uploaded between the check and
    // the copy lands its wrong bytes only in the throwaway intermediate — the live key
    // keeps serving its old bytes
    mockPublishedCount.mockResolvedValue(0);
    bucket('prv').set(thumbPath, 'OLD');
    const realCopy = provider.copy;
    provider.copy = async (fb, fk, tb, tk) => {
      bucket(tb).set(tk, 'REPLACED');
    };
    try {
      stage(THUMB_MD5);
      await expect(storeSubmissionAsset(ctx, 's1', info)).rejects.toMatchObject({ status: 422 });
      expect(bucket('prv').get(thumbPath)).toBe('OLD');
      // The poisoned intermediate is gone too
      expect(keys('hashstore').filter((k) => k.includes('pending'))).toEqual([]);
    } finally {
      provider.copy = realCopy;
    }
  });

  it('writes nothing at the destination when the staged object changed before it was copied', async () => {
    // Re-staged mid-request: only the throwaway intermediate holds the unverified bytes,
    // so it is dropped and nothing lands at the destination
    mockPublishedCount.mockResolvedValue(0);
    const realCopy = provider.copy;
    provider.copy = async (fb, fk, tb, tk) => {
      bucket(fb).set(fk, 'REPLACED');
      await realCopy(fb, fk, tb, tk);
    };
    try {
      stage(THUMB_MD5);
      await expect(storeSubmissionAsset(ctx, 's1', info)).rejects.toMatchObject({ status: 422 });
      expect(keys('prv')).toEqual([]);
    } finally {
      provider.copy = realCopy;
    }
  });
});

describe('removeSubmissionAsset', () => {
  it('deletes the image from both buckets', async () => {
    bucket('prv').set(thumb, 'THUMB');
    bucket('pub').set(thumb, 'THUMB');
    await removeSubmissionAsset(ctx, 's1', thumb);
    expect(keys('prv')).toEqual([]);
    expect(keys('pub')).toEqual([]);
  });

  it('leaves a path outside the submission’s prefix alone', async () => {
    bucket('prv').set('sub/s2/abc/thumbnail.png', 'OTHER');
    await removeSubmissionAsset(ctx, 's1', 'sub/s2/abc/thumbnail.png');
    expect(keys('prv')).toEqual(['sub/s2/abc/thumbnail.png']);
  });
});

describe('publishing and unpublishing', () => {
  beforeEach(() => {
    bucket('prv').set(thumb, 'THUMB');
    bucket('prv').set(banner, 'BANNER');
    // Another submission whose id starts the same way is never touched.
    bucket('prv').set('sub/s10/xyz/thumbnail.png', 'S10');
    bucket('pub').set('sub/s10/xyz/thumbnail.png', 'S10');
  });

  it('copies the whole prefix to the public bucket on publish', async () => {
    expect(await copySubmissionAssetsToPublic(backend(), 's1')).toBe(true);
    expect(keys('pub')).toEqual([thumb, banner, 'sub/s10/xyz/thumbnail.png']);
    expect(keys('prv')).toContain(thumb);
  });

  it('has nothing to copy for a submission without assets', async () => {
    expect(await copySubmissionAssetsToPublic(backend(), 's3')).toBe(false);
  });

  it('removes only the public copy, keeping the private one', async () => {
    await copySubmissionAssetsToPublic(backend(), 's1');
    expect(await removeSubmissionAssetsFromPublic(backend(), 's1')).toBe(true);
    expect(keys('pub')).toEqual(['sub/s10/xyz/thumbnail.png']);
    expect(keys('prv')).toEqual([thumb, banner, 'sub/s10/xyz/thumbnail.png']);
  });

  it('syncs the public bucket to whether any version is published, any number of times', async () => {
    mockPublishedCount.mockResolvedValue(2);
    await syncSubmissionAssets(backend(), 's1');
    await syncSubmissionAssets(backend(), 's1');
    expect(keys('pub')).toEqual([thumb, banner, 'sub/s10/xyz/thumbnail.png']);

    mockPublishedCount.mockResolvedValue(0);
    await syncSubmissionAssets(backend(), 's1');
    await syncSubmissionAssets(backend(), 's1');
    expect(keys('pub')).toEqual(['sub/s10/xyz/thumbnail.png']);
    expect(keys('prv')).toContain(thumb);
    expect(mockPublishedCount).toHaveBeenCalledWith({
      where: { submission_id: 's1', status: 'PUBLISHED' },
    });
  });

  it('deletes everything for a submission from both buckets when it goes', async () => {
    await copySubmissionAssetsToPublic(backend(), 's1');
    await deleteSubmissionAssets(backend(), 's1');
    expect(keys('prv')).toEqual(['sub/s10/xyz/thumbnail.png']);
    expect(keys('pub')).toEqual(['sub/s10/xyz/thumbnail.png']);
  });
});
