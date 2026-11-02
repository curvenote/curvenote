import {
  getPrismaClient,
  Folder,
  StorageBackend,
  KnownBuckets,
  cdnWorkVersionSelect,
} from '@curvenote/scms-server';
import type { WorkRole, WorkVersion } from '@curvenote/scms-db';
import type { SecureContext } from '@curvenote/scms-server';
import {
  allPreviewCacheObjectIdsForCleanup,
  isUnfinishedVersionStatus,
} from '@curvenote/scms-core';
import { dbGetCheckServiceRunsByWorkVersionIds } from '../works.$workId/db.server';
import {
  getCheckRunSummaryByKind,
  selectWorkListVisibleRunsByServiceKind,
} from '../works.$workId/checkServiceRunSummaries';
import {
  getWorkListCheckServices,
  isWorkListCheckRunVisible,
} from './getWorkListCheckServices.server';

export async function dbGetWorksAndSubmissionVersions(userId: string, config: AppConfig) {
  const prisma = await getPrismaClient();
  const works = await prisma.work.findMany({
    where: {
      work_users: {
        some: {
          user_id: userId,
        },
      },
    },
    include: {
      work_users: {
        where: {
          user_id: userId,
        },
        select: {
          role: true,
        },
      },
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
    orderBy: {
      date_created: 'desc',
    },
    take: 50,
  });

  // Transform works to include the user's role with precedence handling
  const mapped = works.map((work) => {
    // Capture raw submission count before we filter (used for exclusion rule below)
    const rawSubmissionCount = work.submissions.length;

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

    // Exclude from listing: single work version + single submission with only unfinished versions.
    // (We already exclude "all versions draft" in the route loader.)
    const excludeAsSingleDraftSubmissionWork =
      work.versions.length === 1 && rawSubmissionCount === 1 && visibleSubmissions.length === 0;

    // Get the highest precedence role: OWNER > CONTRIBUTOR > VIEWER
    const userRoles = work.work_users.map((wu) => wu.role);
    let userRole: WorkRole | 'ORPHANED' = 'ORPHANED';

    if (userRoles.includes('OWNER')) {
      userRole = 'OWNER';
    } else if (userRoles.includes('CONTRIBUTOR')) {
      userRole = 'CONTRIBUTOR';
    } else if (userRoles.includes('VIEWER')) {
      userRole = 'VIEWER';
    }

    // Extract unique sites for filter counting
    const sites = [...new Set(visibleSubmissions.map((sub) => sub.site.name))].filter(Boolean);

    return {
      ...work,
      submissions: visibleSubmissions,
      userRole,
      sites,
      excludeAsSingleDraftSubmissionWork,
    };
  });

  // Drop works that are single-version + single unfinished-only submission (no visible submissions)
  const visibleWorks = mapped
    .filter((w) => !w.excludeAsSingleDraftSubmissionWork)
    .map((work) => {
      const { excludeAsSingleDraftSubmissionWork, ...visibleWork } = work;
      void excludeAsSingleDraftSubmissionWork;
      return visibleWork;
    });

  const nonDraftVersionIds = visibleWorks.flatMap((work) =>
    work.versions.filter((version) => !version.draft).map((version) => version.id),
  );
  const runsByVersionId = await dbGetCheckServiceRunsByWorkVersionIds(nonDraftVersionIds);
  const workListCheckServices = getWorkListCheckServices(config);

  return visibleWorks.map((work) => {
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
    throw new Error('Work not found or access denied');
  }

  // Safety check: Don't delete works with submissions
  if (work.submissions.length > 0) {
    throw new Error('Cannot delete work with submissions');
  }

  // Safety check: Only delete if all versions are drafts
  const allVersionsAreDraft = work.versions.every((v) => v.draft === true);
  if (!allVersionsAreDraft) {
    throw new Error('Cannot delete work with non-draft versions');
  }

  if (work.versions.length === 0) {
    throw new Error('No work versions found to delete');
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
