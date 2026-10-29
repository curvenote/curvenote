import { DOI_CONTENT_TYPE, SITE_DOI_CONFIG_STATUS, isDoiContentType } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';

export function siteDoiContentTypes(hasJournal: boolean): DoiContentType[] {
  return hasJournal
    ? [DOI_CONTENT_TYPE.PREPRINT, DOI_CONTENT_TYPE.JOURNAL_ARTICLE]
    : [DOI_CONTENT_TYPE.PREPRINT];
}

type KindDoiSetup = {
  doiSetupStatus: string | null;
  kindDoiContentType: string | null;
};

/** DOIs are set up on the site, but the kind has no DOI type: turning DOIs on for it is the fix. */
export function kindLacksDois({ doiSetupStatus, kindDoiContentType }: KindDoiSetup): boolean {
  return doiSetupStatus === SITE_DOI_CONFIG_STATUS.ACTIVE && !isDoiContentType(kindDoiContentType);
}
