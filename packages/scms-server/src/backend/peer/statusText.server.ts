import type { Prisma } from '@curvenote/scms-db';
import { z } from 'zod';
import { safeSubmissionVersionJsonUpdate } from '../occ.server.js';
import { isJsonObject } from './receiver/body.js';

export type StatusText = { transition: string; fields: Record<string, string> };

const StatusTextSchema = z.object({
  transition: z.string(),
  fields: z.record(z.string(), z.string()),
});

function metadataOf(current: unknown): Prisma.JsonObject {
  if (isJsonObject(current)) {
    return current as Prisma.JsonObject;
  }
  return {};
}

export async function saveStatusText(submissionVersionId: string, text: StatusText) {
  await safeSubmissionVersionJsonUpdate(submissionVersionId, (current) => ({
    ...metadataOf(current),
    statusText: text,
  }));
}

export async function takeStatusText(submissionVersionId: string): Promise<StatusText | null> {
  let taken: StatusText | null = null;
  await safeSubmissionVersionJsonUpdate(submissionVersionId, (current) => {
    taken = null;
    const { statusText, ...rest } = metadataOf(current);
    if (statusText === undefined) {
      return null;
    }
    const parsed = StatusTextSchema.safeParse(statusText);
    if (parsed.success) {
      taken = parsed.data;
    }
    return rest;
  });
  return taken;
}
