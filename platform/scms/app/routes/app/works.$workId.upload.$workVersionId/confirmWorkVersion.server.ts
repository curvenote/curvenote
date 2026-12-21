import type { Prisma } from '@curvenote/scms-db';
import type { ExtensionCheckHandleActionArgs, AuthorFieldMetadata } from '@curvenote/scms-core';
import {
  scopes,
  getExtensionCheckServicesFromServerConfig,
  loadCheckMaintenanceByServiceIds,
  hasInvalidEnabledUploadChecks,
  buildCheckServiceIdToExtensionMap,
  groupCheckServiceIdsByExtensionAnalyticsEvent,
  ExtensionChecksAnalyticsEventKey,
  hasDocxInMetadata,
} from '@curvenote/scms-core';
import type { SecureContext, WorkVersionCheckName } from '@curvenote/scms-server';
import {
  dbGetUserWorkRoles,
  userHasScope,
  userHasWorkScope,
  getPrismaClient,
  safeWorkVersionJsonUpdate,
  makeDefaultWorkVersionMetadata,
  enqueueAndDispatchJob,
  updateWorkVersionAuthorMetadata,
} from '@curvenote/scms-server';
// eslint-disable-next-line import/no-extraneous-dependencies
import { waitUntil } from '@vercel/functions';
import { uuidv7 } from 'uuidv7';
import { extensions as serverExtensions } from '../../../extensions/server';
import { checkServicesForUser } from '../works.$workId/checkServiceVisibility.server';
import {
  deletePreviewArtifactsForVersion,
  persistThumbnailListingForVersion,
  materializeSelectedThumbnail,
} from './docPreview.server';

async function dispatchEnabledChecksAfterUpload({
  enabledChecks,
  workVersionId,
  ctx,
}: {
  enabledChecks: WorkVersionCheckName[];
  workVersionId: string;
  ctx: NonNullable<ExtensionCheckHandleActionArgs['ctx']>;
}) {
  const checkServices = getExtensionCheckServicesFromServerConfig(ctx.$config, serverExtensions);
  const results = await Promise.allSettled(
    enabledChecks.map(async (kind) => {
      const service = checkServices.find((s) => s.id === kind);
      if (!service?.handleAction) {
        console.warn(`[work-upload] no check service handleAction found for kind=${kind}`);
        return;
      }
      const actionArgs: ExtensionCheckHandleActionArgs = {
        intent: 'execute',
        workVersionId,
        ctx,
        serverExtensions,
        analyticsTrigger: 'upload',
      };
      const { success, error, status } = await service.handleAction(actionArgs);
      if (!success || error) {
        throw new Error(
          `[work-upload] check dispatch failed for kind=${kind} status=${status ?? 'unknown'}: ${
            error?.message ?? 'Check execution failed'
          }`,
        );
      }
    }),
  );
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length > 0) {
    failures.forEach((failure) => {
      console.error('[work-upload] background check dispatch failed', failure.reason);
    });
    throw new Error(
      `[work-upload] ${failures.length} check dispatch${
        failures.length === 1 ? '' : 'es'
      } failed; see prior logs for details`,
    );
  }
}

type ConfirmWorkVersionInput = {
  authorMetadata?: AuthorFieldMetadata;
  authors?: string[];
  thumbnail?: string;
};

type ConfirmWorkVersionResult =
  | { ok: true; dispatchedChecks: WorkVersionCheckName[] }
  | {
      ok: false;
      status: 400 | 403 | 500;
      type: string;
      message: string;
      details?: unknown;
    };

export async function confirmWorkVersion(
  ctx: SecureContext,
  ids: { workId: string; workVersionId: string },
  input: ConfirmWorkVersionInput,
): Promise<ConfirmWorkVersionResult> {
  const { workId, workVersionId } = ids;
  const { authorMetadata, authors = [], thumbnail } = input;
  const workRoles = await dbGetUserWorkRoles(ctx.user.id, workId);
  const userWithWorkRoles = { ...ctx.user, work_roles: workRoles };

  const prisma = await getPrismaClient();
  const timestamp = new Date().toISOString();

  let wv = await prisma.workVersion.findUnique({
    where: { id: workVersionId },
  });

  const currentMetadata = (wv?.metadata as any) || makeDefaultWorkVersionMetadata();
  const enabledChecks = (currentMetadata.checks?.enabled as WorkVersionCheckName[]) || [];

  // A check this user may not be offered (`ExtensionCheckService.scopes`) is not dispatched
  const { visible: uploadCheckServices, hiddenIds: hiddenCheckServiceIds } = checkServicesForUser(
    ctx.$config,
    ctx.user,
    serverExtensions,
  );

  const maintenanceByServiceId = await loadCheckMaintenanceByServiceIds(
    ctx,
    serverExtensions,
    enabledChecks,
  );
  const dispatchableChecks = enabledChecks.filter(
    (name) =>
      !maintenanceByServiceId[name]?.underMaintenance && !hiddenCheckServiceIds.includes(name),
  );

  if (hasInvalidEnabledUploadChecks(currentMetadata, dispatchableChecks, uploadCheckServices)) {
    return {
      ok: false,
      status: 400,
      type: 'validation',
      message:
        'One or more selected checks are not compatible with your uploaded files. Deselect them or adjust your uploads before continuing.',
    };
  }

  if (
    dispatchableChecks.length > 0 &&
    !userHasWorkScope(userWithWorkRoles, scopes.work.id.checks.dispatch, workId)
  ) {
    return {
      ok: false,
      status: 403,
      type: 'general',
      message: 'You do not have permission to dispatch checks for this work',
    };
  }

  const checkServiceExtensionMap = buildCheckServiceIdToExtensionMap(serverExtensions);
  const uploadConfirmedGroups = groupCheckServiceIdsByExtensionAnalyticsEvent(
    dispatchableChecks,
    checkServiceExtensionMap,
    ExtensionChecksAnalyticsEventKey.UPLOAD_CONFIRMED,
  );
  for (const [eventName, confirmedChecks] of uploadConfirmedGroups) {
    await ctx.trackEvent(eventName, {
      workId,
      workVersionId,
      enabledChecks: confirmedChecks,
      dispatchedChecks: confirmedChecks,
    });
  }
  if (uploadConfirmedGroups.size > 0) {
    await ctx.analytics.flush();
  }

  if (authorMetadata) {
    const result = await updateWorkVersionAuthorMetadata(workVersionId, authorMetadata);
    if (!('success' in result)) {
      return {
        ok: false,
        status: 500,
        type: result.data.error.type,
        message: result.data.error.message,
        details: result.data.error.details,
      };
    }
  }

  const checkStatuses: Record<string, any> = {};
  dispatchableChecks.forEach((name) => {
    checkStatuses[name] = {};
  });

  await safeWorkVersionJsonUpdate(workVersionId, (metadata?: Prisma.JsonValue) => {
    const meta = (metadata as Record<string, any>) || makeDefaultWorkVersionMetadata();
    return {
      ...meta,
      checks: {
        enabled: dispatchableChecks,
        ...checkStatuses,
      },
    } as Prisma.JsonObject;
  });

  wv = await prisma.workVersion.update({
    where: { id: workVersionId },
    data: {
      draft: false,
      date_modified: timestamp,
      ...(authors.length > 0 ? { authors } : {}),
    },
  });

  let materializedThumbnailKey: string | null = null;
  if (thumbnail && wv.cdn) {
    try {
      materializedThumbnailKey = await materializeSelectedThumbnail({
        ctx,
        workVersionId,
        cdn: wv.cdn,
        locator: thumbnail,
      });
      if (materializedThumbnailKey) {
        await prisma.workVersion.update({
          where: { id: workVersionId },
          data: { thumbnail: materializedThumbnailKey },
        });
      }
    } catch (error) {
      console.error('[work-upload] thumbnail materialization failed', {
        workId,
        workVersionId,
        error,
      });
    }
  }

  waitUntil(
    persistThumbnailListingForVersion(workVersionId)
      .then(() => deletePreviewArtifactsForVersion(workVersionId))
      .catch((error) => {
        console.warn('[work-upload] preview artifact finalization failed', {
          workId,
          workVersionId,
          error,
        });
      }),
  );

  if (dispatchableChecks.length > 0) {
    waitUntil(
      dispatchEnabledChecksAfterUpload({
        enabledChecks: dispatchableChecks,
        workVersionId,
        ctx,
      }).catch((error) => {
        console.error('[work-upload] background check dispatch failed', {
          workId,
          workVersionId,
          enabledChecks: dispatchableChecks,
          error,
        });
      }),
    );
  }

  if (
    hasDocxInMetadata(wv.metadata) &&
    userHasScope(ctx.user, scopes.app.works.webArticleGeneration, undefined, {
      ignoreSystemAdmin: true,
    })
  ) {
    waitUntil(
      (async () => {
        const jobId = uuidv7();
        await enqueueAndDispatchJob({
          job_id: jobId,
          job_type: 'CONVERTER_TASK',
          payload: {
            work_version_id: workVersionId,
            target: 'web',
            conversion_type: 'docx-pd-curvenote-web',
          },
          invoked_by_id: ctx.user?.id,
        });
      })().catch((error) => {
        console.error('[work-upload] web converter dispatch failed', {
          workId,
          workVersionId,
          error,
        });
      }),
    );
  }

  return { ok: true, dispatchedChecks: dispatchableChecks };
}
