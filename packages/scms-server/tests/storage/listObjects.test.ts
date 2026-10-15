import { afterEach, describe, expect, test, vi } from 'vitest';
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

// 2500 objects: more than one 1000-object page from either provider.
const KEYS = Array.from({ length: 2500 }, (_, i) => `key/${String(i).padStart(4, '0')}`);
const PAGE = 1000;

// Mimics @google-cloud/storage getFiles: one page when autoPaginate is false, otherwise every
// page up to maxResults.
const getFiles = vi.fn(async (opts: { maxResults?: number; autoPaginate?: boolean }) => {
  const names =
    opts.autoPaginate === false
      ? KEYS.slice(0, Math.min(opts.maxResults ?? PAGE, PAGE))
      : KEYS.slice(0, opts.maxResults ?? KEYS.length);
  return [names.map((name) => ({ name }))];
});

vi.mock('@google-cloud/storage', () => ({
  Storage: class {
    bucket() {
      return { getFiles };
    }
  },
}));

const { GcsStorageProvider } = await import('../../src/modules/storage/gcs/provider.server.js');
const { S3StorageProvider } = await import('../../src/modules/storage/s3/provider.server.js');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GcsStorageProvider.listObjects', () => {
  function provider() {
    const p = new GcsStorageProvider({ secretKeyfile: '{"project_id":"test"}' } as any, {});
    p.ensureBucket('prv');
    return p;
  }

  test('lists every object under a prefix, beyond the first page', async () => {
    expect(await provider().listObjects('prv', 'key/')).toHaveLength(2500);
  });

  test('stops at maxResults', async () => {
    expect(await provider().listObjects('prv', 'key/', { maxResults: 1 })).toEqual(['key/0000']);
  });
});

describe('S3StorageProvider.listObjects', () => {
  function provider() {
    return new S3StorageProvider(
      { region: 'us-east-1', accessKeyId: 'x', secretAccessKey: 'y' } as any,
      {},
    );
  }

  function mockPagedSend() {
    return vi.spyOn(S3Client.prototype, 'send').mockImplementation(async (command: any) => {
      if (!(command instanceof ListObjectsV2Command)) throw new Error('unexpected command');
      const start = Number(command.input.ContinuationToken ?? 0);
      const end = Math.min(start + Math.min(command.input.MaxKeys ?? PAGE, PAGE), KEYS.length);
      return {
        Contents: KEYS.slice(start, end).map((Key) => ({ Key })),
        IsTruncated: end < KEYS.length,
        NextContinuationToken: end < KEYS.length ? String(end) : undefined,
      };
    });
  }

  test('lists every object under a prefix, beyond the first page', async () => {
    mockPagedSend();
    expect(await provider().listObjects('prv', 'key/')).toHaveLength(2500);
  });

  test('stops at maxResults', async () => {
    const send = mockPagedSend();
    expect(await provider().listObjects('prv', 'key/', { maxResults: 1 })).toEqual(['key/0000']);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
