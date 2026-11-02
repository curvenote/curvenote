import { describe, expect, test, vi } from 'vitest';
import { LazyStorageProvider } from '../../src/modules/storage/lazy.server.js';
import { createStorageProvider } from '../../src/modules/storage/factory.server.js';
import type { IStorageProvider } from '../../src/modules/storage/provider.interface.js';

function fakeProvider() {
  return {
    type: 'gcs',
    ensureBucket: vi.fn(),
    exists: vi.fn(async () => true),
    download: vi.fn(async () => Buffer.from('data')),
  } as unknown as IStorageProvider & {
    ensureBucket: ReturnType<typeof vi.fn>;
    exists: ReturnType<typeof vi.fn>;
  };
}

describe('LazyStorageProvider', () => {
  test('does not load the provider until the first async call', async () => {
    const real = fakeProvider();
    const load = vi.fn(async () => real);
    const lazy = new LazyStorageProvider('gcs', load, () => '');

    lazy.ensureBucket('pub');
    expect(load).not.toHaveBeenCalled();

    await expect(lazy.exists('pub', 'a.txt')).resolves.toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(real.exists).toHaveBeenCalledWith('pub', 'a.txt');
  });

  test('replays buckets registered before loading, and passes on later ones', async () => {
    const real = fakeProvider();
    const lazy = new LazyStorageProvider(
      'gcs',
      async () => real,
      () => '',
    );

    lazy.ensureBucket('pub');
    lazy.ensureBucket('priv');
    await lazy.exists('pub', 'a.txt');
    expect(real.ensureBucket.mock.calls.map((c) => c[0])).toEqual(['pub', 'priv']);

    lazy.ensureBucket('tmp');
    await lazy.exists('tmp', 'b.txt');
    expect(real.ensureBucket).toHaveBeenLastCalledWith('tmp');
  });

  test('loads the provider once for concurrent calls', async () => {
    const real = fakeProvider();
    const load = vi.fn(async () => real);
    const lazy = new LazyStorageProvider('gcs', load, () => '');

    await Promise.all([
      lazy.exists('pub', 'a'),
      lazy.exists('pub', 'b'),
      lazy.download('pub', 'c'),
    ]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('createStorageProvider', () => {
  test('builds console URLs without loading the provider SDK', () => {
    const gcs = createStorageProvider({ provider: 'gcs', gcs: { secretKeyfile: '{}' } }, {});
    expect(gcs.type).toBe('gcs');
    expect(gcs.consoleUrl('my-bucket', 'a/b.txt')).toBe(
      'https://console.cloud.google.com/storage/browser/my-bucket/a/b.txt',
    );

    const s3 = createStorageProvider(
      {
        provider: 's3',
        s3: { region: 'us-east-1', accessKeyId: 'id', secretAccessKey: 'secret' },
      } as any,
      {},
    );
    expect(s3.consoleUrl('bkt', 'a b')).toBe(
      'https://s3.console.aws.amazon.com/s3/object/bkt?region=us-east-1&prefix=a%20b',
    );

    const azure = createStorageProvider(
      {
        provider: 'azure',
        azure: { connectionString: 'AccountName=acct;AccountKey=key' },
      } as any,
      {},
    );
    expect(azure.consoleUrl('ctr', 'x')).toContain('storageAccounts~2Facct/containerName/ctr');
  });
});
