import { httpError, liveDoiBlocksUnpublish, scopes } from '@curvenote/scms-core';
import { getUserById } from '../context.server.js';
import { userHasScope } from '../scopes.helpers.server.js';
import { dbGetSubmissionVersionLiveDoi } from '../loaders/sites/submissions/liveDoi.server.js';
import type { UserWithRolesDBO } from '../db.types.js';

export function canOverrideLiveDoiLock(user: UserWithRolesDBO | null | undefined) {
  return userHasScope(user, scopes.system.admin);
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
  if (invokedById && canOverrideLiveDoiLock(await getUserById(invokedById))) return;
  throw httpError(409, liveDoiBlocksUnpublish(liveDoi));
}
