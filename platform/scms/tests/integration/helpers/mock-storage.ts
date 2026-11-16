// eslint-disable-next-line import/no-extraneous-dependencies
import { vi } from 'vitest';
import { KnownBuckets } from '@curvenote/scms-core';

export interface MockFolder {
  exists: ReturnType<typeof vi.fn>;
  copy: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  move: ReturnType<typeof vi.fn>;
}

/**
 * The object store a StorageBackend wraps. The job handlers build real Folder and File objects
 * over the backend (createFolder), so those call this rather than the folder mock below. By default
 * every folder holds one file, so it exists and copies.
 */
export interface MockStorageProvider {
  listObjects: ReturnType<typeof vi.fn>;
  exists: ReturnType<typeof vi.fn>;
  getMetadata: ReturnType<typeof vi.fn>;
  setMetadata: ReturnType<typeof vi.fn>;
  copy: ReturnType<typeof vi.fn>;
  move: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
  makePublic: ReturnType<typeof vi.fn>;
}

export class MockStorageBackend {
  knownBucketFromCDN: ReturnType<typeof vi.fn>;
  ensureConnection: ReturnType<typeof vi.fn>;
  cdnFromKnownBucket: ReturnType<typeof vi.fn>;
  folder: MockFolder;
  provider: MockStorageProvider;
  concurrency = 4;

  constructor() {
    this.knownBucketFromCDN = vi.fn().mockImplementation((cdn) => {
      if (cdn === 'https://test-cdn.com') return KnownBuckets.pub;
      if (cdn === 'https://test-cdn-prv.com/') return KnownBuckets.prv;
      return null;
    });
    this.ensureConnection = vi.fn().mockResolvedValue(undefined);
    this.cdnFromKnownBucket = vi.fn().mockImplementation((bucket) => {
      if (bucket === KnownBuckets.pub) return 'https://test-cdn.com';
      if (bucket === KnownBuckets.prv) return 'https://test-cdn-prv.com';
      return null;
    });
    this.folder = createMockFolder();
    this.provider = {
      listObjects: vi
        .fn()
        .mockImplementation(async (_bucket: string, prefix: string) => [
          `${prefix.replace(/\/$/, '')}/index.html`,
        ]),
      exists: vi.fn().mockResolvedValue(true),
      getMetadata: vi.fn().mockResolvedValue({}),
      setMetadata: vi.fn().mockResolvedValue(undefined),
      copy: vi.fn().mockResolvedValue(undefined),
      move: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      makePublic: vi.fn().mockResolvedValue(undefined),
    };
  }
}

export function createMockFolder(): MockFolder {
  return {
    exists: vi.fn().mockResolvedValue(true),
    copy: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    move: vi.fn().mockResolvedValue(undefined),
  };
}

export function createMockStorageBackend(): MockStorageBackend {
  return new MockStorageBackend();
}

export function setupMockStorage() {
  const mockBackend = createMockStorageBackend();
  vi.mock('~/backend/storage', () => ({
    StorageBackend: vi.fn().mockImplementation(() => mockBackend),
    KnownBuckets: {
      pub: 'pub',
      private: 'private',
      tmp: 'tmp',
      cdn: 'cdn',
      prv: 'prv',
      staging: 'staging',
      hashstore: 'hashstore',
    },
    Folder: vi.fn().mockImplementation(() => mockBackend.folder),
  }));
  return mockBackend;
}

export function getMockStorageBackend(): MockStorageBackend {
  return createMockStorageBackend();
}
