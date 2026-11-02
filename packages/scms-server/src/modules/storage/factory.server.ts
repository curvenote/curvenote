import type { IStorageProvider } from './provider.interface.js';
import type { StorageConfig } from './types.js';
import { LazyStorageProvider } from './lazy.server.js';

/**
 * Resolve storage config from the API config.
 *
 * Supports:
 * 1. New style: api.storage.provider + api.storage.<provider>
 * 2. Legacy: api.storageSASecretKeyfile (auto-derives GCS config)
 *
 * Returns null if no storage is configured.
 */
export function resolveStorageConfig(apiConfig: {
  storage?: StorageConfig;
  storageSASecretKeyfile?: string;
}): StorageConfig | null {
  // New style
  if (apiConfig.storage?.provider) {
    return apiConfig.storage;
  }
  // Legacy GCS style
  if (apiConfig.storageSASecretKeyfile) {
    return {
      provider: 'gcs',
      gcs: { secretKeyfile: apiConfig.storageSASecretKeyfile },
    };
  }
  // No storage configured
  return null;
}

/**
 * Create a storage provider from config.
 *
 * @param config - The resolved storage config
 * @param bucketUriMap - Maps logical bucket names (KnownBuckets values) to
 *   provider-specific bucket/container identifiers (the `uri` field from knownBucketInfoMap)
 */
export function createStorageProvider(
  config: StorageConfig,
  bucketUriMap: Record<string, string>,
): IStorageProvider {
  // Each provider module, and its cloud SDK, is imported on first use (see LazyStorageProvider).
  switch (config.provider) {
    case 'gcs': {
      const gcs = config.gcs;
      if (!gcs) throw new Error('GCS storage config missing gcs credentials');
      return new LazyStorageProvider(
        'gcs',
        async () => {
          const { GcsStorageProvider } = await import('./gcs/provider.server.js');
          return new GcsStorageProvider(gcs, bucketUriMap);
        },
        (bucketUri, key) => `https://console.cloud.google.com/storage/browser/${bucketUri}/${key}`,
      );
    }
    case 'azure': {
      const azure = config.azure;
      if (!azure) throw new Error('Azure storage config missing azure credentials');
      const accountName =
        azure.connectionString?.match(/AccountName=([^;]+)/)?.[1] ?? azure.accountName;
      return new LazyStorageProvider(
        'azure',
        async () => {
          const { AzureStorageProvider } = await import('./azure/provider.server.js');
          return new AzureStorageProvider(azure, bucketUriMap);
        },
        // Azure Portal storage explorer link
        (bucketUri, key) =>
          `https://portal.azure.com/#view/Microsoft_Azure_Storage/BlobPropertiesBladeV2/storageAccountId/~2Fsubscriptions~2F...~2FstorageAccounts~2F${accountName}/containerName/${bucketUri}/blobName/${encodeURIComponent(key)}`,
      );
    }
    case 's3': {
      const s3 = config.s3;
      if (!s3) throw new Error('S3 storage config missing s3 credentials');
      return new LazyStorageProvider(
        's3',
        async () => {
          const { S3StorageProvider } = await import('./s3/provider.server.js');
          return new S3StorageProvider(s3, bucketUriMap);
        },
        (bucketUri, key) =>
          `https://s3.console.aws.amazon.com/s3/object/${bucketUri}?region=${s3.region}&prefix=${encodeURIComponent(key)}`,
      );
    }
    default:
      throw new Error(`Unknown storage provider: ${(config as any).provider}`);
  }
}
