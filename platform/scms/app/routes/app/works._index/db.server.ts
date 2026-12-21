import {
  getPrismaClient,
  Folder,
  StorageBackend,
  KnownBuckets,
  cdnWorkVersionSelect,
  dbListMyWorkIds,
  type MyWorksListingQuery,
  type SecureContext,
} from '@curvenote/scms-server';
import type { WorkVersion } from '@curvenote/scms-db';
import {
  allPreviewCacheObjectIdsForCleanup,
  isUnfinishedVersionStatus,
  getCheckRunSummaryByKind,
  selectWorkListVisibleRunsByServiceKind,
} from '@curvenote/scms-core';
import { dbGetCheckServiceRunsByWorkVersionIds } from '../works.$workId/db.server';
import {
  getWorkListCheckServices,
  isWorkListCheckRunVisible,
} from './getWorkListCheckServices.server';

/**
 * One page of My Works: the works the user holds a role on, minus the ones the Drafts page lists
 * (`draftWorkSql`), matching the search and site filter. The page's order comes from the SQL.
 */
export async function dbGetWorksAndSubmissionVersions(
  userId: string,
  config: AppConfig,
  query: MyWorksListingQuery,
  options: {
    /** Check kinds the user may not see (`checkServicesForUser`): their runs are left out. */
    excludeCheckKinds?: string[];
  } = {},
) {
  const { ids, total } = await dbListMyWorkIds(userId, query);
  const prisma = await getPrismaClient();
  const unordered = await prisma.work.findMany({
    where: { id: { in: ids } },
    include: {
      activity: {
        orderBy: {
          date_created: 'desc',
        },
        take: 1,
      },
      submissions: {
        include: {
          site: true,
          slugs: true,
          collection: true,
          activity: {
            include: {
              activity_by: true,
            },
            orderBy: {
              date_created: 'desc',
            },
            take: 1,
          },
          versions: {
            include: {
              submission: {
                include: {
                  site: true,
                  collection: true,
                },
              },
              work_version: { select: cdnWorkVersionSelect },
            },
            orderBy: {
              date_created: 'desc',
            },
          },
        },
      },
      versions: {
        orderBy: {
          date_created: 'desc',
        },
      },
    },
  });
  const byId = new Map(unordered.map((work) => [work.id, work]));
  const works = ids.flatMap((id) => byId.get(id) ?? []);

  // Drop draft versions and list each work's sites
  const mapped = works.map((work) => {
    // Remove draft submission versions and drop submissions that only have drafts.
    // This keeps listings consistent with the "don't show draft submissions/versions" rule.
    const visibleSubmissions = work.submissions
      .map((submission) => {
        const nonDraftVersions = (submission.versions ?? []).filter(
          (v) => !isUnfinishedVersionStatus(v.status),
        );
        if (nonDraftVersions.length === 0) return null;
        return {
          ...submission,
          versions: nonDraftVersions,
        };
      })
      .filter((s): s is NonNullable<typeof s> => !!s);

    // Extract unique sites for filter counting
    const sites = [...new Set(visibleSubmissions.map((sub) => sub.site.name))].filter(Boolean);

    return {
      ...work,
      submissions: visibleSubmissions,
      sites,
    };
  });

  const nonDraftVersionIds = mapped.flatMap((work) =>
    work.versions.filter((version) => !version.draft).map((version) => version.id),
  );
  const runsByVersionId = await dbGetCheckServiceRunsByWorkVersionIds(nonDraftVersionIds, {
    excludeKinds: options.excludeCheckKinds,
  });
  const workListCheckServices = getWorkListCheckServices(config);

  const items = mapped.map((work) => {
    const nonDraftVersions = work.versions.filter((version) => !version.draft);
    const checkRunSummary = getCheckRunSummaryByKind(nonDraftVersions, runsByVersionId);
    const workListCheckRunsByServiceKind = selectWorkListVisibleRunsByServiceKind(
      checkRunSummary,
      (kind, metadata) => isWorkListCheckRunVisible(workListCheckServices, kind, metadata),
    );
    return {
      ...work,
      workListCheckRunsByServiceKind,
    };
  });
  return { items, total };
}

/**
 * Helper function to delete files associated with work versions
 * Deletes entire folders from CDN storage based on work version's cdn_key paths
 */
async function deleteWorkVersionFiles(ctx: SecureContext, workVersions: WorkVersion[]) {
  for (const workVersion of workVersions) {
    if (!workVersion.cdn || !workVersion.cdn_key) {
      continue;
    }

    const cdn = workVersion.cdn;
    const cdnKey = workVersion.cdn_key;

    try {
      const backend = new StorageBackend(ctx, [
        KnownBuckets.prv,
        KnownBuckets.pub,
        KnownBuckets.tmp,
      ]);

      const bucket = backend.knownBucketFromCDN(cdn);
      const folder = new Folder(backend, cdnKey, bucket);

      const exists = await folder.exists();
      if (exists) {
        await folder.delete();
        console.log(`Successfully deleted folder ${cdnKey} for work version ${workVersion.id}`);
      } else {
        console.warn(
          `Folder ${cdnKey} does not exist in storage for work version ${workVersion.id}`,
        );
      }
    } catch (error) {
      console.error(`Error deleting folder ${cdnKey} for work version ${workVersion.id}:`, error);
      // Continue with other work versions even if one fails
    }
  }
}

/**
 * Why a draft can't be deleted, with the status the action answers: 404 when the work isn't there
 * or isn't the caller's to delete, 400 when it can't be deleted (submitted, published, empty).
 */
export class DraftDeleteRefusedError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404,
  ) {
    super(message);
    this.name = 'DraftDeleteRefusedError';
  }
}

/**
 * DANGEROUS: Delete a draft work and all its associated data
 *
 * This function permanently deletes a draft work that has no submissions.
 * It handles deletion of work versions, work users, the work itself, and associated files.
 *
 * @param ctx - The secure context containing user authentication and configuration
 * @param workId - The ID of the work to delete
 * @param userId - The ID of the user attempting to delete the work (for access control)
 *
 * @throws {Error} When work is not found, user lacks access, or work has submissions
 * @throws {Error} When work is not a draft
 *
 * @returns {Promise<void>} Resolves when deletion is complete
 *
 * @example
 * ```typescript
 * await dangerouslyDeleteDraftWork(ctx, 'work-123', 'user-456');
 * ```
 *
 * @description
 * The deletion process follows this order:
 * 1. Validates work exists and user has OWNER access
 * 2. Ensures work has NO submissions (safety check)
 * 3. Ensures all work versions are drafts (safety check)
 * 4. Uses database transaction to delete in safe order:
 *    - Delete work versions
 *    - Delete work_users (foreign key constraint)
 *    - Delete the work itself
 * 5. After successful transaction: Delete associated files from CDN storage
 *
 * SAFETY FEATURES:
 * - Only allows deletion if user is OWNER of the work
 * - Prevents deletion if work has any submissions
 * - Only deletes works where ALL versions are drafts
 * - Files are deleted AFTER database transaction to prevent orphaned records
 * - Foreign key constraints respected by deleting work_users before work
 *
 * WARNING: This function performs DANGEROUS hard deletions that cannot be undone.
 * Use only for cleaning up draft works without submissions.
 */
export async function dangerouslyDeleteDraftWork(
  ctx: SecureContext,
  workId: string,
  userId: string,
) {
  const prisma = await getPrismaClient();

  // Get the work with all its versions and check for submissions
  const work = await prisma.work.findFirst({
    where: {
      id: workId,
      work_users: {
        some: {
          user_id: userId,
          role: 'OWNER', // Only owners can delete
        },
      },
    },
    include: {
      versions: true,
      submissions: true, // Check if work has any submissions
    },
  });

  if (!work) {
    throw new DraftDeleteRefusedError('Work not found or access denied', 404);
  }

  // Safety check: Don't delete works with submissions
  if (work.submissions.length > 0) {
    throw new DraftDeleteRefusedError('Cannot delete work with submissions', 400);
  }

  // Safety check: Only delete if all versions are drafts
  const allVersionsAreDraft = work.versions.every((v) => v.draft === true);
  if (!allVersionsAreDraft) {
    throw new DraftDeleteRefusedError('Cannot delete work with non-draft versions', 400);
  }

  if (work.versions.length === 0) {
    throw new DraftDeleteRefusedError('No work versions found to delete', 400);
  }

  // Store versions for file deletion after transaction
  const workVersions = work.versions;

  // Version-scoped document-preview cache rows (Object table) for these versions. These
  // aren't reachable via foreign keys (they're keyed by work-version id + file md5), so
  // they must be cleaned up explicitly or they leak when a draft is deleted before
  // confirm-work would have reclaimed them. Strictly version-scoped: never touches rows
  // belonging to another work/version (e.g. a byte-identical file in someone else's
  // still-open upload screen).
  const previewCacheIds = Array.from(
    new Set(
      workVersions.flatMap((version) =>
        allPreviewCacheObjectIdsForCleanup(version.id, version.metadata),
      ),
    ),
  );

  // Delete in the correct order to handle foreign key constraints
  await prisma.$transaction(async (tx) => {
    // Delete all work versions
    await tx.workVersion.deleteMany({
      where: { work_id: workId },
    });

    // Delete work users (foreign key constraint)
    await tx.workUser.deleteMany({
      where: { work_id: workId },
    });

    // Delete the version-scoped preview cache rows.
    if (previewCacheIds.length > 0) {
      await tx.object.deleteMany({
        where: { id: { in: previewCacheIds } },
      });
    }

    // Delete the work itself
    await tx.work.delete({
      where: { id: workId },
      select: { id: true },
    });
  });

  // Delete files from CDN storage after successful database transaction
  await deleteWorkVersionFiles(ctx, workVersions);
}
