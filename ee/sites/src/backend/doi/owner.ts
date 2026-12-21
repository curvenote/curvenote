import { SITE_DOI_CONFIG_MODE } from '@curvenote/scms-core';
import type { SiteDoiConfigDTO } from './types.js';

/** Owner shown for Curvenote's own prefix; CURVENOTE_PREFIX rows store no prefix_owner. */
export const CURVENOTE_OWNER_NAME = 'Curvenote Inc.';

export function prefixOwner(
  config: Pick<SiteDoiConfigDTO, 'mode' | 'prefix_owner'>,
): string | null {
  return config.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX
    ? config.prefix_owner
    : CURVENOTE_OWNER_NAME;
}
