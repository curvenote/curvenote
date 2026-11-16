import type { FileUploadConfig } from '@curvenote/scms-core';

/** Short enough for a search result or a link card without being cut off. */
export const SEO_DESCRIPTION_MAX = 300;

export const SEO_FIELDS = ['description', 'thumbnail', 'banner'] as const;
export type SeoField = (typeof SEO_FIELDS)[number];

export const SEO_UPLOAD_SLOTS = {
  thumbnail: 'submission-seo-thumbnail',
  banner: 'submission-seo-banner',
} as const;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'];

/** The thumbnail and banner, each one image. */
export const SEO_UPLOAD_CONFIGS: Record<'thumbnail' | 'banner', FileUploadConfig> = {
  thumbnail: {
    slot: SEO_UPLOAD_SLOTS.thumbnail,
    label: 'Thumbnail',
    description: 'The image on cards, in search and in link previews',
    optional: true,
    multiple: false,
    ignoreDuplicates: true,
    accept: 'image/*',
    mimeTypes: IMAGE_TYPES,
    maxSize: 2 * 1024 * 1024,
  },
  banner: {
    slot: SEO_UPLOAD_SLOTS.banner,
    label: 'Banner',
    description: 'The wide image across the top of the article',
    optional: true,
    multiple: false,
    ignoreDuplicates: true,
    accept: 'image/*',
    mimeTypes: IMAGE_TYPES,
    maxSize: 5 * 1024 * 1024,
  },
};

/** The field a slot uploads, or undefined for a slot this page doesn't take. */
export function seoFieldForSlot(slot: unknown): 'thumbnail' | 'banner' | undefined {
  if (slot === SEO_UPLOAD_SLOTS.thumbnail) return 'thumbnail';
  if (slot === SEO_UPLOAD_SLOTS.banner) return 'banner';
  return undefined;
}

/** The upload config for a slot, or undefined for a slot this page doesn't take. */
export function seoUploadConfig(slot: unknown): FileUploadConfig | undefined {
  const field = seoFieldForSlot(slot);
  return field ? SEO_UPLOAD_CONFIGS[field] : undefined;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/**
 * The stored file's name: the field, with the image type's extension, e.g. `thumbnail.png`.
 * It goes under the submission's assets, `sub/<submissionId>/<md5>/<name>`. Undefined for a
 * type the page doesn't take.
 */
export function seoImageName(field: 'thumbnail' | 'banner', contentType: string) {
  const ext = EXTENSIONS[contentType];
  return ext ? `${field}.${ext}` : undefined;
}

/**
 * The version whose description, thumbnail and banner are "what was submitted": the latest
 * published one, which readers see, or else the latest finished one.
 */
export function submittedVersion<T extends { status: string }>(versionsNewestFirst: T[]) {
  return versionsNewestFirst.find((v) => v.status === 'PUBLISHED') ?? versionsNewestFirst[0];
}

type ManifestImages = {
  banner?: string | null;
  bannerOptimized?: string | null;
  projects?: { banner?: string | null; bannerOptimized?: string | null }[];
};

/** The banner the work was built with, from its site manifest: the optimized one first. */
export function manifestBanner(config: ManifestImages | null | undefined) {
  if (!config) return undefined;
  const project = config.projects?.[0];
  return (
    project?.bannerOptimized ??
    project?.banner ??
    config.bannerOptimized ??
    config.banner ??
    undefined
  );
}
