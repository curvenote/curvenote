import type { DoiDeps } from './types.js';
import { dbCountSiteLiveRegistrations } from './db.server.js';
import { DOI_ERRORS } from './errors.js';

type PrivacyChange = {
  siteId: string;
  wasPrivate: boolean;
  makePrivate: boolean;
  /** system:doi:override-lock */
  canOverrideDoiLock: boolean;
};

export async function refuseMakingSitePrivate(
  client: Pick<DoiDeps['prisma'], 'doiRegistration'>,
  { siteId, wasPrivate, makePrivate, canOverrideDoiLock }: PrivacyChange,
): Promise<string | null> {
  if (wasPrivate || !makePrivate || canOverrideDoiLock) return null;
  return (await dbCountSiteLiveRegistrations(client, siteId)) > 0
    ? DOI_ERRORS.privateSiteHasRegistrations
    : null;
}
