import { z } from 'zod';
import { isValidDomain } from '../../domains.js';

/** `Object.type` of every sites-router row; the table is shared, so always filter on it. */
export const SITES_ROUTER_TYPE = 'sites-router';

export function sitesRouterObjectId(slug: string) {
  return `${SITES_ROUTER_TYPE}:${slug}`;
}

const SLUG_PATTERN = /^[a-z0-9-_]+$/;

/** A route slug, trimmed and lowercased: letters, digits, `-` and `_`. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SLUG_PATTERN, 'Slug may only use letters, digits, - and _');

/** A target hostname, trimmed and lowercased, with no scheme, port or path. */
export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isValidDomain, 'Enter a domain such as lab.example.org, with no https:// or path');

export const sitesRouterDataSchema = z.object({ slug: slugSchema, domain: domainSchema });

export type SitesRouterRoute = z.infer<typeof sitesRouterDataSchema>;
