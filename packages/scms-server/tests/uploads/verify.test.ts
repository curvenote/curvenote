/* eslint-disable import/no-extraneous-dependencies */
/**
 * `checkStagedUpload` compares a staged hashstore object against what the caller declared
 * at stage time — the object is content-addressed by client claim, so a mismatching object must
 * not be committed under its md5. `md5OfObjectMetadata` trusts only the digest the provider
 * computed itself: S3's hex ETag and GCS's `md5Hash` (the server computes or validates it at
 * upload). Azure's `contentMD5` is metadata the uploader's signed URL lets them write, so a staged
 * object's bytes are hashed whenever the provider's own digest cannot confirm the declared md5.
 */
import { describe, test, expect } from 'vitest';
import { Readable } from 'stream';
import {
  checkStagedUpload,
  md5OfObjectMetadata,
  verifiedStagedCopy,
} from '../../src/backend/uploads/verify.server.js';

const MD5 = '0123456789abcdef0123456789abcdef';
const EMPTY_MD5 = 'd41d8cd98f00b204e9800998ecf8427e';
const info = { path: 'a.pdf', content_type: 'application/pdf', md5: MD5, size: 10 };

/** The 422 `File.metadata()` throws when `assertExists` finds no object. */
const notFound = () => new Response('not found', { status: 422 });

function file(
  metadata: Record<string, unknown> | undefined | Error,
  bytes = Buffer.alloc(0),
  providerType: 's3' | 'gcs' | 'azure' | 'fake' = 's3',
) {
  return {
    backend: { provider: { type: providerType } },
    metadata: async () => {
      if (metadata === undefined) throw notFound();
      if (metadata instanceof Error) throw metadata;
      return metadata;
    },
    readStream: async () => Readable.from([bytes]),
  } as never;
}

function meta(partial: Record<string, unknown>) {
  return {
    name: 'k',
    size: 10,
    etag: '',
    md5Hash: '',
    contentType: 'application/pdf',
    bucket: 'b',
    metadata: {},
    ...partial,
  };
}

const base64Md5 = Buffer.from(MD5, 'hex').toString('base64');

describe('md5OfObjectMetadata', () => {
  test('an S3 hex ETag (quoted or not) is the md5 the provider computed', () => {
    expect(md5OfObjectMetadata(meta({ etag: MD5 }), 's3')).toBe(MD5);
    expect(md5OfObjectMetadata(meta({ etag: `"${MD5}"` }), 's3')).toBe(MD5);
    expect(md5OfObjectMetadata(meta({ etag: MD5.toUpperCase() }), 's3')).toBe(MD5);
  });

  test('a GCS md5Hash is the provider-computed digest: trusted, decoded base64 to hex', () => {
    expect(md5OfObjectMetadata(meta({ md5Hash: base64Md5 }), 'gcs')).toBe(MD5);
  });

  test('the same md5Hash on Azure is client-settable metadata and is not trusted', () => {
    expect(md5OfObjectMetadata(meta({ md5Hash: base64Md5 }), 'azure')).toBeUndefined();
    expect(md5OfObjectMetadata(meta({ md5Hash: base64Md5 }))).toBeUndefined();
  });

  test('a multipart ETag and an empty digest report no md5', () => {
    expect(md5OfObjectMetadata(meta({ etag: `${MD5}-4` }), 's3')).toBeUndefined();
    expect(md5OfObjectMetadata(meta({}), 's3')).toBeUndefined();
  });

  test('a GCS object with no digest (composite) reports no md5', () => {
    expect(md5OfObjectMetadata(meta({ md5Hash: 'not-base64!!' }), 'gcs')).toBeUndefined();
    expect(md5OfObjectMetadata(meta({}), 'gcs')).toBeUndefined();
  });
});

describe('checkStagedUpload', () => {
  test('a staged object matching the declared md5 and size is ok, and carries its etag', async () => {
    expect(await checkStagedUpload(file(meta({ etag: MD5 })), info)).toEqual({
      status: 'ok',
      etag: MD5,
    });
  });

  test('a staged object whose content type differs is still ok: the declared type is applied to the copy', async () => {
    const check = await checkStagedUpload(
      file(meta({ etag: MD5, contentType: 'text/plain' })),
      info,
    );
    expect(check.status).toBe('ok');
  });

  test('a GCS staged object is confirmed by its md5Hash without reading the bytes', async () => {
    // The bytes hash to something else entirely: the provider digest is the check
    const check = await checkStagedUpload(
      file(meta({ md5Hash: base64Md5 }), Buffer.from('unread'), 'gcs'),
      info,
    );
    expect(check.status).toBe('ok');
  });

  test('an object that is not there is missing', async () => {
    expect(await checkStagedUpload(file(undefined), info)).toEqual({ status: 'missing' });
  });

  test('a transient metadata failure is thrown, not reported as missing, so a retry can run', async () => {
    await expect(checkStagedUpload(file(new Error('connection reset')), info)).rejects.toThrow(
      'connection reset',
    );
  });

  test('a size mismatch is reported (a poisoned upload)', async () => {
    const check = await checkStagedUpload(file(meta({ etag: MD5, size: 3 })), info);
    expect(check).toEqual({
      status: 'mismatch',
      field: 'size',
      declared: info.size,
      actual: 3,
    });
  });

  test('an etag that is not the declared md5 falls back to hashing the bytes (SSE-KMS, multipart)', async () => {
    // An SSE-KMS or multipart etag is unrelated to the object's md5; the bytes are what counts
    const check = await checkStagedUpload(
      file(meta({ etag: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', size: 0 })),
      { ...info, md5: EMPTY_MD5, size: 0 },
    );
    expect(check.status).toBe('ok');
  });

  test('a digest the uploader can write (Azure md5Hash) never short-circuits the byte hash', async () => {
    // md5Hash says the object matches the declared md5, but its bytes do not
    const check = await checkStagedUpload(
      file(meta({ md5Hash: base64Md5 }), Buffer.from('not the declared bytes'), 'azure'),
      info,
    );
    expect(check.status).toBe('mismatch');
    expect(check.status === 'mismatch' && check.field).toBe('md5');
  });

  test('bytes that do not hash to the declared md5 are a mismatch (a poisoned upload)', async () => {
    const check = await checkStagedUpload(file(meta({}), Buffer.from('wrong')), info);
    expect(check.status).toBe('mismatch');
    expect(check.status === 'mismatch' && check.field).toBe('md5');
  });
});

/**
 * A fake object store for `verifiedStagedCopy`: `objects` maps a key to its metadata and
 * bytes, `copy` duplicates an entry and `delete` removes it. `written` records every key a
 * copy landed at, so a test can assert the destination was never written.
 */
function objectStore(providerType: 's3' | 'gcs' | 'azure' | 'fake' = 's3') {
  const objects: Record<string, { metadata: any; bytes: Buffer }> = {};
  const written: string[] = [];
  const backend = { provider: { type: providerType } };
  function make(id: string, bucket: string) {
    return {
      id,
      bucket,
      backend,
      metadata: async () => {
        if (!objects[id]) throw notFound();
        return objects[id].metadata;
      },
      readStream: async () => {
        if (!objects[id]) throw notFound();
        return Readable.from([objects[id].bytes]);
      },
      copy: async (newPath: string, newBucket?: string) => {
        if (!objects[id]) throw notFound();
        objects[newPath] = objects[id];
        written.push(newPath);
        return make(newPath, newBucket ?? bucket);
      },
      delete: async () => {
        delete objects[id];
      },
      setContentType: async () => ({}),
    } as never;
  }
  return { objects, written, make };
}

describe('verifiedStagedCopy', () => {
  test('verified bytes land at the destination; the intermediate is deleted', async () => {
    const { objects, written, make } = objectStore();
    objects['u/abc'] = { metadata: meta({ etag: MD5 }), bytes: Buffer.alloc(10) };
    const src = make('u/abc', 'hashstore');
    const dest = make('cdnKey/a.pdf', 'pub');
    await verifiedStagedCopy(src, dest, info);
    expect(objects['cdnKey/a.pdf']).toBeDefined();
    // Nothing a client could write or a CDN serve is left behind
    expect(Object.keys(objects).filter((k) => k.includes('pending'))).toEqual([]);
    expect(written.filter((k) => k.includes('pending'))).toHaveLength(1);
  });

  test('a staged object swapped to wrong bytes fails before the destination is touched', async () => {
    const { objects, written, make } = objectStore();
    // What the copy of the staged object plants is wrong bytes — the staged object was
    // re-uploaded between checkStagedUpload and this copy
    objects['u/abc'] = { metadata: meta({ etag: MD5 }), bytes: Buffer.alloc(10) };
    const src = make('u/abc', 'hashstore');
    const dest = make('cdnKey/a.pdf', 'pub');
    // dest holds a live object already: it must keep its bytes through the failure
    objects['cdnKey/a.pdf'] = { metadata: meta({ etag: MD5 }), bytes: Buffer.alloc(10) };
    (src as any).copy = async (pendingId: string) => {
      objects[pendingId] = { metadata: meta({ etag: '' }), bytes: Buffer.from('wrong') };
      written.push(pendingId);
      return make(pendingId, 'hashstore');
    };
    const err = await verifiedStagedCopy(src, dest, info).catch((e) => e);
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(422);
    // The destination was never written: the live object still holds its bytes
    expect(written.filter((k) => k === 'cdnKey/a.pdf')).toEqual([]);
    expect(objects['cdnKey/a.pdf'].bytes.toString()).not.toBe('wrong');
    // The poisoned intermediate is gone
    expect(Object.keys(objects).filter((k) => k.includes('pending'))).toEqual([]);
  });

  test('a storage failure propagates (a caller can retry) and still deletes the intermediate', async () => {
    const { objects, make } = objectStore();
    objects['u/abc'] = { metadata: meta({ etag: MD5 }), bytes: Buffer.alloc(10) };
    const src = make('u/abc', 'hashstore');
    const dest = make('cdnKey/a.pdf', 'pub');
    const pendingMake = make;
    (src as any).copy = async (pendingId: string) => {
      objects[pendingId] = objects['u/abc'];
      const pending = pendingMake(pendingId, 'hashstore');
      (pending as any).copy = async () => {
        throw new Error('connection reset');
      };
      return pending;
    };
    await expect(verifiedStagedCopy(src, dest, info)).rejects.toThrow('connection reset');
    expect(Object.keys(objects).filter((k) => k.includes('pending'))).toEqual([]);
  });
});
