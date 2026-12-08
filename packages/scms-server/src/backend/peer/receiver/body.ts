import type { Prisma } from '@curvenote/scms-db';
import type { SubmitFile } from '@curvenote/scms-peer';
import type { ReceivedVersion } from '@curvenote/submission-receiver';

export type ReceivedBody = Pick<ReceivedVersion, 'metadata' | 'files'>;

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function withReceivedBody(current: unknown, body: ReceivedBody): Prisma.JsonObject {
  const merged: Record<string, unknown> = { ...(isJsonObject(current) ? current : {}) };
  if (body.metadata.form !== undefined) {
    merged.form = body.metadata.form;
  }
  merged.peer = { metadata: body.metadata, files: body.files };
  return merged as Prisma.JsonObject;
}

export function readReceivedBody(metadata: unknown): ReceivedBody {
  const peer = isJsonObject(metadata) && isJsonObject(metadata.peer) ? metadata.peer : {};
  return {
    metadata: isJsonObject(peer.metadata) ? peer.metadata : {},
    files: Array.isArray(peer.files) ? (peer.files as SubmitFile[]) : [],
  };
}
