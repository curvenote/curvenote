// The request body schemas for POST /v1/works and POST /v1/works/:workId/versions. They live
// here, not in a route module, because a route module's other exports reach the client bundle,
// and these import limits from @curvenote/scms-server.
import { z } from 'zod';
import {
  MAX_FIELD_ITEMS,
  MAX_FIELD_ITEM_CHARS,
  MAX_FIELD_JSON_BYTES,
  MAX_CONTAINS_ITEMS,
} from '@curvenote/scms-server';

export const CreateWorkPostBodySchema = z
  .object({
    cdn: z.url().max(2048).optional(),
    cdn_key: z.string().min(1).max(255).optional(),
    key: z
      .string()
      .min(8, { error: 'key must be at least 8 characters' })
      .max(128, { error: 'key must be less than 128 characters' })
      .regex(/[a-zA-Z][a-zA-Z0-9_-]{7,127}/)
      .optional(),
    title: z.string().min(1).max(500).optional(),
    description: z.string().max(5000).optional(),
    authors: z.array(z.string().min(1).max(MAX_FIELD_ITEM_CHARS)).max(MAX_FIELD_ITEMS).optional(),
    author_details: z.array(z.record(z.string(), z.any())).max(MAX_FIELD_ITEMS).optional(),
    date: z.string().max(64).optional(),
    doi: z.string().max(255).optional(),
    canonical: z.boolean().optional(),
    contains: z
      .array(z.string().min(1).max(MAX_FIELD_ITEM_CHARS))
      .max(MAX_CONTAINS_ITEMS)
      .optional(),
    metadata: z.record(z.string(), z.any()).optional(),
    tags: z.array(z.string().min(1).max(255)).max(64).optional(),
  })
  .superRefine((body, ctx) => {
    const hasCdnPair = !!body.cdn && !!body.cdn_key;
    const hasOnlyOneCdnField = (!!body.cdn && !body.cdn_key) || (!body.cdn && !!body.cdn_key);
    if (hasOnlyOneCdnField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'cdn and cdn_key must be provided together',
      });
    }
    if (!hasCdnPair && !body.title) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'title is required when cdn/cdn_key are not provided',
      });
    }
    // Records have no element cap: bound their serialized UTF-8 size instead.
    for (const field of ['author_details', 'metadata'] as const) {
      const value = body[field];
      if (
        value !== undefined &&
        new TextEncoder().encode(JSON.stringify(value)).byteLength > MAX_FIELD_JSON_BYTES
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${field} must be at most ${MAX_FIELD_JSON_BYTES} bytes when serialized`,
          path: [field],
        });
      }
    }
  });
