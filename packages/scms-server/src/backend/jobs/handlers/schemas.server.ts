/* eslint-disable import/no-named-as-default-member */
import { z } from 'zod';
import { CONVERSION_TYPES, type ConversionType } from '@curvenote/common';
import { LINK_METADATA_KEY_MAX } from '../../loaders/links/config.js';
import { KnownBuckets } from '../../storage/constants.server.js';

/*
 * Zod schemas for validating and typing job payload and result objects
 * We are expecting general validation to happen at the route loader level
 * so cn assume we have a valid job_type and payload & result objects
 */

export const CreatePublishJobPayloadSchema = z.object({
  site_id: z.uuid(),
  user_id: z.string().min(1),
  submission_version_id: z.uuid(),
  cdn: z.url(),
  // `key` is a CDN/storage path prefix (historically a UUID, now relaxed)
  key: z.string().min(1),
  date_published: z.iso.date('Date must be in YYYY-MM-DD format').optional(),
  updates_slug: z.boolean().optional(),
});

export type CreatePublishJobPayload = z.infer<typeof CreatePublishJobPayloadSchema>;

export const PublishJobResultsSchema = z
  .object({
    files_transfered: z.boolean().optional(),
    work_version_updated: z.boolean().optional(),
    submission_updated: z.boolean().optional(),
    slug_updated: z.boolean().optional(),
    date_published_updated: z.boolean().optional(),
    /** Publish: the submission's assets (sub/<submissionId>/) were copied to the public bucket. */
    submission_assets_published: z.boolean().optional(),
    /** Unpublish: the last published version went, so the public copy of its assets did too. */
    submission_assets_removed: z.boolean().optional(),
    cdn: z.url().optional(),
    key: z.string().min(1).optional(),
  })
  .refine((input) => {
    if (input.files_transfered) return input.cdn && input.key;
    return true;
  });

export type PublishJobResults = z.infer<typeof PublishJobResultsSchema>;

export const UnpublishJobResultsSchema = z.object({});
export type UnpublishJobResults = z.infer<typeof UnpublishJobResultsSchema>;

export const CreateStorageMoveJobPayloadSchema = z.object({
  from: z.object({
    bucket: z.nativeEnum(KnownBuckets),
    path: z.string().min(1),
  }),
  to: z.object({
    bucket: z.nativeEnum(KnownBuckets),
    path: z.string().min(1),
  }),
});

export type CreateStorageMoveJobPayload = z.infer<typeof CreateStorageMoveJobPayloadSchema>;

export const CreateStorageRemoveJobPayloadSchema = z.object({
  bucket: z.nativeEnum(KnownBuckets),
  path: z.string().min(1),
});

export type CreateStorageRemoveJobPayload = z.infer<typeof CreateStorageRemoveJobPayloadSchema>;

/** Payload for CONVERTER_TASK job. work_version_id required; target and conversion_type have defaults. */
export const CreateConverterTaskPayloadSchema = z.object({
  work_version_id: z.uuid('work_version_id is required'),
  target: z.enum(['pdf', 'web']).default('pdf'),
  conversion_type: z.enum(CONVERSION_TYPES).default('docx-pd-curvenote-pdf'),
});

export type CreateConverterTaskPayload = z.infer<typeof CreateConverterTaskPayloadSchema>;

/** Payload for FETCH_LINK_METADATA: link metadata cache keys (`doi:10.…`), as queueLinkMetadata sends them. */
export const FetchLinkMetadataPayloadSchema = z.object({
  keys: z
    .array(
      z
        .string()
        .regex(/^doi:10\.\S+$/, 'a key is doi:<DOI>')
        .max(LINK_METADATA_KEY_MAX),
    )
    .min(1)
    .max(50),
});

export type FetchLinkMetadataPayload = z.infer<typeof FetchLinkMetadataPayloadSchema>;
