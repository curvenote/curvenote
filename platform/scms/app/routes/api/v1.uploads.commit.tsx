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
  checkStagedUpload,
  verifiedStagedCopy,
  MAX_UPLOAD_COMMIT_FILES,
  MAX_UPLOAD_FILE_PATH_LENGTH,
  MAX_UPLOAD_CONTENT_TYPE_LENGTH,
} from '@curvenote/scms-server';
import { app, httpError, machine } from '@curvenote/scms-core';
import { extensions } from '../../extensions/server';

const UploadCommitPostBodySchema = z.object({
  cdn: z.url(),
  cdnKey: z.uuid(),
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
    // each entry costs a staged-object HEAD check and a copy — an uncapped array is
    // unbounded storage fan-out per request
    .max(MAX_UPLOAD_COMMIT_FILES, {
      error: `files must hold at most ${MAX_UPLOAD_COMMIT_FILES} entries; commit a larger deploy in several requests`,
    }),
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
  const body = await ensureJsonBodyFromMethod(args.request, ['POST'], { config: ctx.$config });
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
  // A staged object is content-addressed by client claim: what was actually uploaded must match
  // the declared size and md5 before anything is copied to the CDN; the copy then sets the
  // declared content type on the destination object
  const checks = await Promise.all(
    files.map(async ({ file, info }) =>
      limit(async () => {
        let check;
        try {
          check = await checkStagedUpload(file, info);
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
        } catch (_e) {
          check = await checkStagedUpload(file, info);
        }
        return { file, info, check };
      }),
    ),
  );
  const missing = checks.filter((c) => c.check.status === 'missing');
  const mismatched = checks.filter((c) => c.check.status === 'mismatch');

  if (missing.length > 0) {
    // The paths ride in the `missing` body field: the message is also the response's reason
    // phrase, and a caller-supplied path list would grow the status line without limit
    throw httpError(422, `Missing staged uploads: ${missing.length} file(s)`, {
      missing: missing.map((c) => c.info),
    });
  }
  if (mismatched.length > 0) {
    // Drop the objects that don't match their name, so a later stage signs a fresh PUT instead
    // of returning them as already cached. Only a caller whose namespace is its own does this: a
    // legacy handshake reads a shared one.
    if (!ctx.authorized.handshake) {
      await Promise.all(mismatched.map(({ file }) => file.delete().catch(() => undefined)));
    }
    throw httpError(422, 'Staged uploads failed verification', {
      mismatched: mismatched.map(({ info, check }) => ({
        path: info.path,
        ...(check.status === 'mismatch' ? check : {}),
      })),
    });
  }

  const failed = (
    await Promise.all(
      checks.map(async ({ file, info }, index) =>
        limit(async () => {
          const target = backend.knownBucketFromCDN(data.cdn);
          for (let attempt = 0; attempt < 2; attempt++) {
            const dest = new File(backend, destinations[index], target);
            let destWasLive = true;
            let copied: File | null = null;
            try {
              destWasLive = await dest.exists();
              // The staged object could be re-uploaded between the check above and this
              // copy: verifiedStagedCopy stages the bytes through a private intermediate
              // and verifies it, so this key — live or fresh — only ever receives proven
              // bytes; a swapped staged object fails the file without touching it
              copied = await verifiedStagedCopy(file, dest, info);
              // The declared type is what the CDN serves; the staged object's stored type can
              // differ (two files in one upload may share bytes but declare different types)
              await copied.setContentType(info.content_type);
              return null;
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
            } catch (_e) {
              // A copy this request wrote must not stay at a fresh key when its write fails;
              // a live key is left alone — the object may already serve the verified bytes
              if (!destWasLive) await copied?.delete().catch(() => undefined);
              // retry once
            }
          }
          return info;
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
