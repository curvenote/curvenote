import { data } from 'react-router';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import { ensureTrailingSlash } from '@curvenote/scms-core/server';
import {
  File,
  KnownBuckets,
  StorageBackend,
  getPrismaClient,
  getSignedCDNQuery,
  withValidFormData,
  type Context,
  type SecureContext,
} from '@curvenote/scms-server';
import {
  PHOTO_UPLOAD,
  imageTypeOf,
  isProfilePath,
  profilePhotoPath,
  userProfilePrefix,
} from './profile-photo';

/**
 * The profile photo is stored in the private bucket at a path the server picks
 * (`profile-photo.ts`), and recorded on the user as `User.data.profile.photo`.
 */
type ProfileData = { profile?: { photo?: string } };

/** The photo's path from a user's `data`, if they have one. */
export function photoPathOf(userData: unknown) {
  return ((userData ?? {}) as ProfileData).profile?.photo;
}

async function dbGetPhotoPath(userId: string) {
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { data: true } });
  return photoPathOf(user?.data);
}

/**
 * Records the photo's path on the user, or removes it with `null`, keeping the rest of `data`,
 * and gives back the path it replaced. The user's row is locked while `data` is read and
 * written, so a write to another key (a sign-up step, another tab) or a second upload can't be
 * lost in between, and each caller deletes only the photo it replaced.
 */
async function dbSetPhotoPath(userId: string, path: string | null) {
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { data: true } });
    const current = (user.data ?? {}) as Record<string, any> & ProfileData;
    const previous = current.profile?.photo;
    const profile = { ...current.profile };
    if (path) profile.photo = path;
    else delete profile.photo;
    await tx.user.update({
      where: { id: userId },
      data: {
        data: { ...current, profile },
        date_modified: new Date().toISOString(),
      },
    });
    return previous;
  });
}

/**
 * Signed addresses, kept for half their 24-hour life. Each photo has its own path, so a new or
 * removed photo never gets an old address, and the same photo keeps one address across pages,
 * where the browser can cache it.
 */
const SIGNED_FOR_MS = 12 * 60 * 60 * 1000;
const signed = new Map<string, { url: string; until: number }>();

/**
 * The photo's address for SCMS's own pages. On Google Cloud that's the private CDN, signed for
 * the user's profile prefix; other storage (S3, Azure, MinIO locally) can't check that signature
 * at its CDN, so it gets the provider's signed read URL. Undefined when there's no photo. Pass
 * the path when the caller has it (the signed-in user's `data`), to skip reading the user.
 */
export async function profilePhotoUrl(ctx: Context, userId: string, knownPath?: string | null) {
  const path = knownPath === undefined ? await dbGetPhotoPath(userId) : knownPath;
  if (!path || !isProfilePath(path, userId)) return undefined;
  const cached = signed.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  const url = await signPhoto(ctx, userId, path);
  if (url) {
    if (signed.size > 1000) signed.clear();
    signed.set(path, { url, until: Date.now() + SIGNED_FOR_MS });
  }
  return url;
}

async function signPhoto(ctx: Context, userId: string, path: string) {
  const backend = new StorageBackend(ctx, [KnownBuckets.prv]);
  const prvCdn = ctx.$config.api.knownBucketInfoMap.prv.cdn;
  if (backend.provider.type === 'gcs' && prvCdn) {
    const cdn = ensureTrailingSlash(prvCdn);
    const query = getSignedCDNQuery(ctx, `${cdn}${userProfilePrefix(userId)}`);
    return `${cdn}${path}${query ? `?${query}` : ''}`;
  }
  try {
    return await new File(backend, path, KnownBuckets.prv).sign();
  } catch (error) {
    console.warn('[profile-photo] no photo to sign', { userId, path, error });
    return undefined;
  }
}

async function deletePhoto(ctx: Context, path: string | undefined, userId: string) {
  if (!path || !isProfilePath(path, userId)) return;
  const backend = new StorageBackend(ctx, [KnownBuckets.prv]);
  await new File(backend, path, KnownBuckets.prv).delete();
}

const CompletePhotoSchema = zfd.formData({
  // The one image the user staged for this slot.
  completedFiles: zfd.json(
    z
      .array(z.object({ md5: z.string().regex(/^[a-f0-9]{32}$/i), content_type: z.string() }))
      .length(1),
  ),
});

function badRequest(message: string) {
  return data({ error: { type: 'general' as const, message } }, { status: 400 });
}

/**
 * The upload's last step: the image the signed-in user staged becomes their photo. Its size is
 * checked on the stored file, and its type from its first bytes, not from what the browser said.
 * The previous photo is deleted. Gives back the new photo's address for the editor to show.
 */
export async function actionCompletePhotoUpload(ctx: SecureContext, formData: FormData) {
  return withValidFormData(
    CompletePhotoSchema,
    formData,
    async ({ completedFiles: [image] }) => {
      const backend = new StorageBackend(ctx, [KnownBuckets.hashstore, KnownBuckets.prv]);
      // Staged files are kept per user: only the signed-in user's own can be taken.
      const staged = new File(backend, `${ctx.user.id}/${image.md5}`, KnownBuckets.hashstore);
      if (!(await staged.exists())) return badRequest('The photo wasn’t uploaded');
      const { contentType, size } = await staged.metadata();
      if (PHOTO_UPLOAD.maxSize && size > PHOTO_UPLOAD.maxSize) {
        return badRequest('That photo is too large');
      }
      // The stored type is what the browser declared: the bytes have to agree with it.
      const actualType = imageTypeOf(await staged.download());
      const path = profilePhotoPath(ctx.user.id, image.md5, contentType);
      if (!path || actualType !== contentType || !PHOTO_UPLOAD.mimeTypes?.includes(contentType)) {
        return badRequest('A photo has to be a WebP, PNG or JPEG image');
      }
      let previous: string | undefined;
      try {
        await staged.copy(path, KnownBuckets.prv);
        previous = await dbSetPhotoPath(ctx.user.id, path);
      } catch (error) {
        console.warn('[profile-photo] storing the photo failed', { userId: ctx.user.id, error });
        return badRequest('The photo couldn’t be stored');
      }
      if (previous !== path) await deletePhoto(ctx, previous, ctx.user.id);
      return { ok: true as const, url: await profilePhotoUrl(ctx, ctx.user.id) };
    },
    { errorFields: { type: 'general' } },
  );
}

/** Removes the photo: from the user, then from storage. */
export async function actionRemovePhoto(ctx: SecureContext) {
  const previous = await dbSetPhotoPath(ctx.user.id, null);
  await deletePhoto(ctx, previous, ctx.user.id);
  return { ok: true as const };
}
