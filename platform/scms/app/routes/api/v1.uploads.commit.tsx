import type { Route } from './+types/v1.uploads.commit';
import { z } from 'zod';
import {
  ensureJsonBodyFromMethod,
  validate,
  withAPISecureContext,
  withAPIWorkerContext,
  countJobActivity,
  registerExtensionJobs,
  requireJobGrant,
  stageNamespace,
  KnownBuckets,
  StorageBackend,
  File,
  assertCanCommitToCdnKey,
  commitDestination,
  requireScopes,
} from '@curvenote/scms-server';
import { app, httpError, machine } from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

const UploadCommitPostBodySchema = z.object({
  cdn: z.url(),
  cdnKey: z.uuid(),
  files: z.array(
    z.object({
      path: z.string(),
      content_type: z.string(),
      // Names the staged object (`<namespace>/<md5>` in the hashstore), so a hex digest only
      md5: z.string().regex(/^[a-f0-9]{32}$/i, 'md5 must be a hex digest'),
      size: z.number(),
    }),
  ),
});
import pLimit from 'p-limit';

export const config = { maxDuration: 300 };

export async function loader(args: Route.LoaderArgs) {
  await withAPISecureContext(args);
  return Response.json({
    message: '🚀 Deployment Facility for Curvenote Sites 📚',
  });
}

export async function action(args: Route.ActionArgs) {
  // A scoped job token is a credential here, decided by its upload grants
  const ctx = await withAPIWorkerContext(args, {
    allowJobHandshake: true,
    allowJobToken: true,
    extensionJobs: registerExtensionJobs(extensions),
  });
  // A user caller needs app:uploads:create (USER and SERVICE hold it). A job handshake and a
  // job token are not users: a job token is decided by its upload grant
  if (!ctx.authorized.handshake && !ctx.authorized.job) {
    requireScopes(ctx.user, [app.uploads.create]);
  }
  const body = await ensureJsonBodyFromMethod(args.request, ['POST']);
  const data = validate(UploadCommitPostBodySchema, body);
  // Every file must land under the key (400 otherwise), before anything is read or copied
  const destinations = data.files.map((info) => commitDestination(data.cdnKey, info.path));
  // A job token needs the commit grant on every destination, before any storage call
  for (const key of destinations) {
    requireJobGrant(ctx, machine.uploadsCommit, { kind: 'upload', cdn: data.cdn, key });
  }

  const backend = new StorageBackend(ctx, [KnownBuckets.hashstore]);
  // A key a work version or router uses is written only by those who may
  await assertCanCommitToCdnKey(ctx, backend, data.cdn, data.cdnKey);

  // Staged objects are read from the caller's own namespace only: a user's id, `jobs/<jobId>` for
  // a job token, the service account's id for a legacy handshake
  const namespace = stageNamespace(ctx);
  // no rate limiting here, as we are just creating js objects, no calls
  const files = data.files.map((info, index) => {
    return {
      file: new File(backend, `${namespace}/${info.md5}`, KnownBuckets.hashstore),
      info,
      destination: destinations[index],
    };
  });

  console.info(`Committing ${files.length} files`);

  const limit = pLimit(backend.concurrency);
  const missing = (
    await Promise.all(
      files.map(async ({ file, info }) =>
        limit(async () => {
          let exists = false;
          try {
            exists = await file.exists();
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
          } catch (_e) {
            exists = await file.exists();
          }
          if (!exists) return info; // return info on missing files
          return null;
        }),
      ),
    )
  ).filter((f) => f != null);

  if (missing.length > 0) {
    throw httpError(422, `Missing staged uploads: ${missing.map((f) => f?.path).join(', ')}`, {
      missing,
    });
  }

  const failed = (
    await Promise.all(
      files.map(async ({ file, info, destination }) =>
        limit(async () => {
          try {
            await file.copy(destination, backend.knownBucketFromCDN(data.cdn));
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
          } catch (_e) {
            try {
              await file.copy(destination, backend.knownBucketFromCDN(data.cdn));
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
            } catch (__e) {
              return info;
            }
          }
          return null;
        }),
      ),
    )
  ).filter((f) => f != null);

  let message = `${files.length} files deployed to ${data.cdn}/${data.cdnKey}`;
  if (failed.length > 0) {
    console.error(`Failed to deploy ${failed.length} files`, { failed });
    message += `; ${failed.length} files failed to deploy.`;
  }

  // Reaper activity: a job's own token or handshake keeps its job alive while the reaper is on
  await countJobActivity(ctx);
  return Response.json({ message, failed });
}
