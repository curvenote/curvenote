import type { DoiDeps } from './types.js';
import { dbCountSiteLiveRegistrations } from './db.server.js';
import { DOI_ERRORS } from './errors.js';

type PrivacyChange = {
  siteId: string;
  wasPrivate: boolean;
  makePrivate: boolean;
  isSystemAdmin: boolean;
};

export async function refuseMakingSitePrivate(
  client: Pick<DoiDeps['prisma'], 'doiRegistration'>,
  { siteId, wasPrivate, makePrivate, isSystemAdmin }: PrivacyChange,
): Promise<string | null> {
  if (wasPrivate || !makePrivate || isSystemAdmin) return null;
  return (await dbCountSiteLiveRegistrations(client, siteId)) > 0
    ? DOI_ERRORS.privateSiteHasRegistrations
    : null;
}
