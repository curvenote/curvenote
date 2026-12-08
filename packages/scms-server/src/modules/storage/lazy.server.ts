import type { Readable } from 'stream';
import type { IStorageProvider } from './provider.interface.js';
import type { FileMetadata, ProviderType, SignedUploadResult } from './types.js';

/**
 * A storage provider whose real implementation, and with it the cloud SDK, is imported on its
 * first async call. The GCS, Azure and S3 SDKs are hundreds of files between them, and a server
 * cold start would otherwise load all three whether or not the deployment uses them.
 *
 * `ensureBucket` is recorded and replayed once the provider loads; `consoleUrl` is passed in so
 * it stays synchronous.
 */
export class LazyStorageProvider implements IStorageProvider {
  private provider: Promise<IStorageProvider> | undefined;
  private readonly buckets = new Set<string>();

  constructor(
    readonly type: ProviderType,
    private readonly load: () => Promise<IStorageProvider>,
    private readonly makeConsoleUrl: (bucketUri: string, key: string) => string,
  ) {}

  private get(): Promise<IStorageProvider> {
    this.provider ??= this.load().then((provider) => {
      for (const bucket of this.buckets) provider.ensureBucket(bucket);
      return provider;
    });
    return this.provider;
  }

  ensureBucket(logicalName: string): void {
    this.buckets.add(logicalName);
    // Already loading or loaded: register it on the real provider too.
    void this.provider?.then((provider) => provider.ensureBucket(logicalName));
  }

  async exists(bucket: string, key: string): Promise<boolean> {
    return (await this.get()).exists(bucket, key);
  }

  async getMetadata(bucket: string, key: string): Promise<FileMetadata> {
    return (await this.get()).getMetadata(bucket, key);
  }

  async setMetadata(
    bucket: string,
    key: string,
    meta: { contentType?: string; customTime?: string; metadata?: Record<string, string> },
  ): Promise<FileMetadata> {
    return (await this.get()).setMetadata(bucket, key, meta);
  }

  async signReadUrl(bucket: string, key: string, expiresInSeconds: number): Promise<string> {
    return (await this.get()).signReadUrl(bucket, key, expiresInSeconds);
  }

  async signUploadUrl(
    bucket: string,
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<SignedUploadResult> {
    return (await this.get()).signUploadUrl(bucket, key, contentType, expiresInSeconds);
  }

  async download(bucket: string, key: string): Promise<Buffer> {
    return (await this.get()).download(bucket, key);
  }

  async createReadStream(
    bucket: string,
    key: string,
    opts?: { decompress?: boolean },
  ): Promise<Readable> {
    return (await this.get()).createReadStream(bucket, key, opts);
  }

  async writeStream(
    bucket: string,
    key: string,
    stream: Readable,
    contentType: string,
  ): Promise<void> {
    return (await this.get()).writeStream(bucket, key, stream, contentType);
  }

  async writeBuffer(
    bucket: string,
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    return (await this.get()).writeBuffer(bucket, key, buffer, contentType);
  }

  async copy(fromBucket: string, fromKey: string, toBucket: string, toKey: string): Promise<void> {
    return (await this.get()).copy(fromBucket, fromKey, toBucket, toKey);
  }

  async move(fromBucket: string, fromKey: string, toBucket: string, toKey: string): Promise<void> {
    return (await this.get()).move(fromBucket, fromKey, toBucket, toKey);
  }

  async delete(bucket: string, key: string): Promise<void> {
    return (await this.get()).delete(bucket, key);
  }

  async makePublic(bucket: string, key: string): Promise<void> {
    return (await this.get()).makePublic(bucket, key);
  }

  async listObjects(
    bucket: string,
    prefix: string,
    opts?: { delimiter?: string; maxResults?: number },
  ): Promise<string[]> {
    return (await this.get()).listObjects(bucket, prefix, opts);
  }

  consoleUrl(bucketUri: string, key: string): string {
    return this.makeConsoleUrl(bucketUri, key);
  }
}
