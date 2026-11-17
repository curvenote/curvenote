import type { TagDTO, TagRefDTO } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';

/** Fields read by {@link formatTagDTO}. */
export type TagRow = { id: string; name: string; label: string };

/**
 * Catalog page row. Not a DTO — `date_created` and `submission_count` must not
 * leak onto `SiteDTO.tags`.
 */
export type TagCatalogRow = TagRow & { date_created: string; submission_count: number };

export function formatTagDTO(row: TagRow): TagDTO {
  return { id: row.id, name: row.name, label: row.label };
}

/**
 * A tag without its catalog `id`, for payloads read by external consumers.
 * They key on `name`, which is unique per site and URL-safe; `id` is only
 * needed by the admin write path, which reads the catalog directly.
 */
export function formatTagRefDTO(row: Omit<TagRow, 'id'>): TagRefDTO {
  return { name: row.name, label: row.label };
}

/**
 * A submission's editorial tags as {@link formatTagRefDTO} reads them, ordered by
 * label. Every endpoint that returns `submission_tags` selects them with this, so
 * they all return the same list.
 */
export const submissionTagRefsSelect = {
  select: { tag: { select: { name: true, label: true } } },
  orderBy: { tag: { label: 'asc' } },
} satisfies Prisma.Submission$tagsArgs;
