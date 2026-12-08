import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { formatDate } from '@curvenote/common';
import { FileMetadataSectionItemSchema, type FileMetadataSectionItem } from '@curvenote/scms-core';
import type { Prisma } from '@curvenote/scms-db';
import type { FileToSave } from '@curvenote/submission-receiver';
import type { Context } from '../../context.server.js';
import { safeWorkVersionJsonUpdate } from '../../occ.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { StorageBackend } from '../../storage/backend.server.js';
import { KnownBuckets } from '../../storage/constants.server.js';
import { File as StorageFile } from '../../storage/file.server.js';
import { resolveBucketForCdn } from '../../storage/resolveBucketForCdn.server.js';
import { isJsonObject } from './body.js';
import { latestReceivedVersion } from './latest.server.js';

export type ReceivedFile = FileToSave & { response: Response };

function labelMaxLength() {
  return FileMetadataSectionItemSchema.shape.label.unwrap().maxLength ?? undefined;
}

const UNSAFE_SEGMENTS = new Set(['', '.', '..']);

function pathSegment(value: string): string {
  const segment = value.split(/[\\/]/).pop() ?? '';
  if (UNSAFE_SEGMENTS.has(segment)) {
    return '_';
  }
  return segment;
}

async function receivedStorage(bId: string) {
  const latest = await latestReceivedVersion(bId);
  if (!latest) {
    throw new Error(`no received version for ${bId}`);
  }
  const prisma = await getPrismaClient();
  const version = await prisma.submissionVersion.findUniqueOrThrow({
    where: { id: latest.submissionVersionId },
    select: { work_version: { select: { id: true, cdn: true, cdn_key: true } } },
  });
  const { id, cdn, cdn_key } = version.work_version;
  if (!cdn || !cdn_key) {
    throw new Error(`work version ${id} has no storage location`);
  }
  return { workVersionId: id, cdn, cdnKey: cdn_key };
}

function withFile(metadata: unknown, entry: FileMetadataSectionItem): Prisma.JsonObject {
  const current = isJsonObject(metadata) ? metadata : {};
  const files = isJsonObject(current.files) ? current.files : {};
  return { ...current, files: { ...files, [entry.path]: entry } } as Prisma.JsonObject;
}

async function storeFile(ctx: Context, received: ReceivedFile, backend?: StorageBackend) {
  const { file, index, response } = received;
  const target = await receivedStorage(received.bId);
  const storage = backend ?? new StorageBackend(ctx, [KnownBuckets.prv]);
  const bucket = resolveBucketForCdn(ctx, storage, target.cdn);
  const name = pathSegment(file.name);
  const path = `${target.cdnKey}/${pathSegment(file.slot)}/${index}/${name}`;
  const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
  const bytes = await response.arrayBuffer();
  const buffer = Buffer.from(bytes);
  await new StorageFile(storage, path, bucket).writeStream(Readable.from(buffer), contentType);
  const entry: FileMetadataSectionItem = {
    name,
    size: buffer.byteLength,
    type: contentType.split(';')[0].trim(),
    path,
    md5: createHash('md5').update(buffer).digest('hex'),
    uploadDate: formatDate(),
    slot: file.slot,
    label: file.label.slice(0, labelMaxLength()),
  };
  await safeWorkVersionJsonUpdate(target.workVersionId, (metadata) => withFile(metadata, entry));
}

export async function saveReceivedFile(
  ctx: Context,
  received: ReceivedFile,
  backend?: StorageBackend,
): Promise<boolean> {
  try {
    await storeFile(ctx, received, backend);
  } catch (error) {
    console.error(`Could not save ${received.file.name} received for ${received.bId}`, error);
    return false;
  }
  return true;
}
