import { z } from 'zod';
import type { Route } from './+types/v1.uploads.stage';
import {
  ensureJsonBodyFromMethod,
  validate,
  withAPISecureContext,
  withAPIWorkerContext,
  countJobActivity,
  registerExtensionJobs,
  authorizeOnAny,
  stageNamespace,
  KnownBuckets,
  StorageBackend,
  stageFilesForUpload,
  requireScopes,
  MAX_UPLOAD_STAGE_FILES,
  MAX_UPLOAD_FILE_PATH_LENGTH,
  MAX_UPLOAD_CONTENT_TYPE_LENGTH,
} from '@curvenote/scms-server';
import { app, error403, machine } from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

const UploadStagePostBodySchema = z.object({
  // over the files cap a client stages in several requests; it sends the key the first
  // request minted back on the next ones, so the whole deploy still commits under one key.
  // `assertCanCommitToCdnKey` at commit remains the only gate on what the key may write.
  cdnKey: z.uuid().optional(),
  files: z
    .array(
      z.object({
        path: z.string().max(MAX_UPLOAD_FILE_PATH_LENGTH),
        content_type: z.string().max(MAX_UPLOAD_CONTENT_TYPE_LENGTH),
        // Names the staged object (`<namespace>/<md5>` in the hashstore), so a hex digest only
        md5: z.string().regex(/^[a-f0-9]{32}$/i, 'md5 must be a hex digest'),
        size: z.number().int().nonnegative(),
      }),
    )
    // each entry costs a staged-object HEAD check and a presigned URL per miss — an
    // uncapped array is unbounded storage fan-out per request
    .max(MAX_UPLOAD_STAGE_FILES, {
      error: `files must hold at most ${MAX_UPLOAD_STAGE_FILES} entries; stage a larger deploy in several requests`,
    }),
});

export const config = { maxDuration: 300 };

export async function loader(args: Route.LoaderArgs) {
  await withAPISecureContext(args);
  return Response.json({
    message: '🏗 Upload Facility for Curvenote Sites 📚',
  });
}

export async function action(args: Route.ActionArgs) {
  // A legacy job handshake is validated by the wrapper (signature, issuer, audience present,
  // expiry) and stages under its user, the service account. A scoped job token needs an upload
  // `stage` grant on some prefix, since the request names no destination; the commit checks the
  // destination. It stages under `jobs/<jobId>`.
  const ctx = await withAPIWorkerContext(args, {
    allowJobHandshake: true,
    allowJobToken: true,
    extensionJobs: registerExtensionJobs(extensions),
  });
  if (ctx.authorized.job && !authorizeOnAny(ctx.$jobPrincipal!, machine.uploadsStage, 'upload')) {
    throw error403();
  }
  // A user caller needs app:uploads:create (USER and SERVICE hold it). A job handshake and a
  // job token are not users: a job token is decided by its upload grant
  if (!ctx.authorized.handshake && !ctx.authorized.job) {
    requireScopes(ctx.user, [app.uploads.create]);
  }
  const body = await ensureJsonBodyFromMethod(args.request, ['POST'], { config: ctx.$config });
  const data = validate(UploadStagePostBodySchema, body);

  const backend = new StorageBackend(ctx, [KnownBuckets.hashstore]);
  const result = await stageFilesForUpload(backend, data.files, stageNamespace(ctx), data.cdnKey);

  // Reaper activity: a job's own token or handshake keeps its job alive while the reaper is on
  await countJobActivity(ctx);
  return Response.json(result);
}
