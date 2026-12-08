import { z } from 'zod';
import { hasCredentials, hostRefusal, isSecureOrLocal } from './origin.js';
import { parseWith, positiveInteger, text, type Parsed } from './parsed.js';
import { parseWorkFields } from './work.js';

export type SubmitFile = { name: string; label: string; slot: string; url: string };

export type SubmitBody = {
  aRef: string;
  version: number;
  metadata: Record<string, unknown>;
  files: SubmitFile[];
};

export type SubmitAccepted = { bId: string; status: 'received' };

const FILE_URL_ISSUE =
  'file url must be an https link (http only on localhost) without credentials';

const FILE_HOST_ISSUE = 'file url must name a public host, not localhost or an IP address';

function isTrustedFileLink(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }
  const url = new URL(value);
  return isSecureOrLocal(url) && !hasCredentials(url);
}

function isPublicFileHost(value: string, self: URL): boolean {
  return hostRefusal(new URL(value), self) === null;
}

function submitFileSchema(self: URL) {
  return z.object({
    name: text('file name'),
    label: text('file label'),
    slot: z.string({ error: 'file slot is required' }).min(1, 'file slot is required'),
    url: z
      .string({ error: 'file url must be a string' })
      .refine(isTrustedFileLink, { error: FILE_URL_ISSUE, abort: true })
      .refine((value) => isPublicFileHost(value, self), FILE_HOST_ISSUE),
  });
}

function submitBodySchema(self: URL) {
  return z.object({
    aRef: text('aRef'),
    version: positiveInteger('version'),
    metadata: z.record(z.string(), z.unknown(), { error: 'metadata must be an object' }),
    files: z
      .array(submitFileSchema(self), { error: 'files must be a list' })
      .min(1, 'files must have at least one file'),
  });
}

export function parseSubmitBody(value: unknown, selfOrigin: string): Parsed<SubmitBody> {
  const parsed = parseWith(submitBodySchema(new URL(selfOrigin)), value);
  if (!parsed.ok) {
    return parsed;
  }
  const work = parseWorkFields(parsed.value.metadata);
  if (!work.ok) {
    return work;
  }
  return parsed;
}
