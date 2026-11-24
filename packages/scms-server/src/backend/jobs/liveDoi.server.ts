import {
  hasOtherPublishedVersion,
  httpError,
  liveDoiBlocksUnpublish,
  scopes,
} from '@curvenote/scms-core/server';
import { getUserById } from '../context.server.js';
import { userHasScope } from '../scopes.helpers.server.js';
import {
  dbGetSubmissionVersionLiveDoi,
  dbGetSubmissionVersionStatuses,
} from '../loaders/sites/submissions/liveDoi.server.js';
import type { UserWithRolesDBO } from '../db.types.js';

/** Who may unpublish the only published version carrying a live DOI: `system:doi:override-lock`. */
export function canOverrideLiveDoiLock(user: UserWithRolesDBO | null | undefined) {
  return userHasScope(user, scopes.system.doi.overrideLock);
}

export async function assertLiveDoiAllowsUnpublish({
  submissionVersionId,
  invokedById,
}: {
  submissionVersionId: string;
  invokedById: string | undefined;
}) {
  const liveDoi = await dbGetSubmissionVersionLiveDoi(submissionVersionId);
  if (!liveDoi) return;
  const versions = await dbGetSubmissionVersionStatuses(submissionVersionId);
  if (hasOtherPublishedVersion(versions, submissionVersionId)) return;
  if (invokedById && canOverrideLiveDoiLock(await getUserById(invokedById))) return;
  throw httpError(409, liveDoiBlocksUnpublish(liveDoi));
}
