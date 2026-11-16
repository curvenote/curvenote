import { uuidv7 as uuid } from 'uuidv7';
import { ActivityType } from '@curvenote/scms-db';
import { error403, scopes, TrackEvent } from '@curvenote/scms-core/server';
import type { SecureContext } from '../../context.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { userHasWorkScope } from '../../scopes.helpers.server.js';

/**
 * Sets or clears `archived` and records who did it as a work activity, with no work
 * version: archiving applies to every version. Nothing else about the work changes. A work
 * already in that state is left alone, so a repeat or stale request records nothing.
 * @returns Whether the work changed
 */
export async function dbSetWorkArchived(
  workId: string,
  archived: boolean,
  activityByUserId: string,
) {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.work.updateMany({
      where: { id: workId, archived: !archived },
      data: { archived, date_modified: now },
    });
    if (count === 0) return false;
    await tx.activity.create({
      data: {
        id: uuid(),
        date_created: now,
        date_modified: now,
        activity_by_id: activityByUserId,
        activity_type: archived ? ActivityType.WORK_ARCHIVED : ActivityType.WORK_UNARCHIVED,
        work_id: workId,
      },
      select: { id: true },
    });
    return true;
  });
}

/**
 * Archive or unarchive a work for its owner (`work:archive`), and send the analytics event.
 * @param ctx - The signed-in user
 * @param workId - The work
 * @param archived - True to archive, false to unarchive
 * @returns Whether the work changed
 */
export async function setArchived(ctx: SecureContext, workId: string, archived: boolean) {
  if (!userHasWorkScope(ctx.user, scopes.work.id.archive, workId)) {
    throw error403('Only an owner can archive this work');
  }
  const changed = await dbSetWorkArchived(workId, archived, ctx.user.id);
  if (changed) {
    await ctx
      .trackEvent(archived ? TrackEvent.WORK_ARCHIVED : TrackEvent.WORK_UNARCHIVED, { workId })
      .catch((error) => console.error('Failed to track work archiving:', error));
  }
  return changed;
}
