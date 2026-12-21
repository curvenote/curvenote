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
import type { ImageFraming } from '@curvenote/image-editor';
import {
  PHOTO_ORIGINAL_UPLOAD,
  PHOTO_UPLOAD,
  imageTypeOf,
  isProfilePath,
  profileOriginalPath,
  profilePhotoPath,
  userProfilePrefix,
} from './profile-photo';
import { ORIGINAL_SIZE, optimizePhoto } from './profile-photo-image.server';
import { findLinkedPhoto, type PhotoSource } from './linked-photo.server';

/**
 * The profile photo is stored in the private bucket at a path the server picks
 * (`profile-photo.ts`), and recorded on the user as `User.data.profile.photo`. The image it was
 * framed from is kept beside it, to reframe it later: `photoOriginal`, with `photoFraming`.
 * Photos saved before originals were kept have neither.
 */
type Profile = {
  photo?: string;
  photoOriginal?: string;
  photoFraming?: ImageFraming;
  photoSource?: PhotoSource;
};
type ProfileData = { profile?: Profile };

/** The photo's path from a user's `data`, if they have one. */
export function photoPathOf(userData: unknown) {
  return ((userData ?? {}) as ProfileData).profile?.photo;
}

/** The provider of the linked account the photo came from, from a user's `data`, if known. */
export function photoProviderOf(userData: unknown) {
  return ((userData ?? {}) as ProfileData).profile?.photoSource?.provider ?? null;
}

async function dbGetProfile(userId: string) {
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { data: true } });
  return ((user?.data ?? {}) as ProfileData).profile ?? {};
}

type PhotoUpdate = {
  photo: string;
  original?: string;
  framing?: ImageFraming;
  source?: PhotoSource;
};

/**
 * Records the photo on the user, or removes it with `null`, keeping the rest of `data`, and
 * gives back the paths it replaced. A photo saved without an `original` was reframed from the
 * one already kept, which stays with the source it came from; its framing is kept only while there's an original to frame.
 * The user's row is locked while `data` is read and written, so a write to another key (a
 * sign-up step, another tab) or a second upload can't be lost in between, and each caller
 * deletes only the files it replaced.
 */
export async function dbSetPhoto(userId: string, next: PhotoUpdate | null) {
  const prisma = await getPrismaClient();
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { data: true } });
    const current = (user.data ?? {}) as Record<string, any> & ProfileData;
    const previous = { photo: current.profile?.photo, original: current.profile?.photoOriginal };
    const profile: Profile = { ...current.profile };
    delete profile.photo;
    delete profile.photoFraming;
    if (!next || next.original) {
      delete profile.photoOriginal;
      delete profile.photoSource;
    }
    if (next) {
      profile.photo = next.photo;
      if (next.original) profile.photoOriginal = next.original;
      if (next.source) {
        profile.photoSource = next.source;
      }
      if (profile.photoOriginal && next.framing) profile.photoFraming = next.framing;
    }
    await tx.user.update({
      where: { id: userId },
      data: {
        // Plain JSON: Prisma's JSON type doesn't take an interface.
        data: { ...current, profile: profile as Record<string, any> },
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
  const path = knownPath === undefined ? (await dbGetProfile(userId)).photo : knownPath;
  return signedProfileUrl(ctx, userId, path);
}

/**
 * The image the user's photo was framed from, and how, for the editor to reframe it: null
 * when they have no photo, or one saved before originals were kept.
 */
export async function profilePhotoOriginal(ctx: Context, userId: string) {
  const { photo, photoOriginal, photoFraming } = await dbGetProfile(userId);
  if (!photo) return null;
  const src = await signedProfileUrl(ctx, userId, photoOriginal);
  return src ? { src, framing: photoFraming ?? null } : null;
}

async function signedProfileUrl(ctx: Context, userId: string, path: string | undefined | null) {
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

const StagedFile = z.object({ md5: z.string().regex(/^[a-f0-9]{32}$/i), content_type: z.string() });

const CompletePhotoSchema = zfd.formData({
  // The one image the user staged for this slot.
  completedFiles: zfd.json(z.array(StagedFile).length(1)),
  // The image it was framed from, staged in the original's slot, when a new one was chosen.
  original: zfd.json(StagedFile.optional()),
  // A linked account's id, when the picture came from it.
  source: zfd.text(z.string().optional()),
  // How it was framed (`ImageFraming`), kept with the original.
  framing: zfd.json(
    z
      .object({
        zoom: z.number().min(0.1).max(10),
        x: z.number().min(-10).max(10),
        y: z.number().min(-10).max(10),
        background: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .nullable(),
      })
      .optional(),
  ),
});

/**
 * A file the signed-in user staged, checked and re-encoded for storing: its size against the
 * slot's limit, and its type from its first bytes, which have to agree with what the browser
 * declared. A string is the problem, to answer with.
 */
async function readStaged(
  ctx: SecureContext,
  backend: StorageBackend,
  image: z.infer<typeof StagedFile>,
  config: typeof PHOTO_UPLOAD,
  size?: number,
): Promise<Buffer | string> {
  // Staged files are kept per user: only the signed-in user's own can be taken.
  const staged = new File(backend, `${ctx.user.id}/${image.md5}`, KnownBuckets.hashstore);
  if (!(await staged.exists())) return 'The photo wasn’t uploaded';
  const { contentType, size: fileSize } = await staged.metadata();
  if (config.maxSize && fileSize > config.maxSize) return 'That photo is too large';
  const bytes = await staged.download();
  if (imageTypeOf(bytes) !== contentType || !config.mimeTypes?.includes(contentType)) {
    return 'A photo has to be a WebP, PNG or JPEG image';
  }
  try {
    return await optimizePhoto(bytes, size);
  } catch (error) {
    console.warn('[profile-photo] the photo couldn’t be read', { userId: ctx.user.id, error });
    return 'That photo couldn’t be read';
  }
}

function badRequest(message: string) {
  return data({ error: { type: 'general' as const, message } }, { status: 400 });
}

/**
 * The upload's last step: the image the signed-in user staged becomes their photo, and, when a
 * new one was chosen, the image it was framed from is kept beside it with its framing, to
 * reframe it later. Each is checked (`readStaged`) and stored re-encoded as WebP
 * (`optimizePhoto`), not as uploaded: the photo at most 256 px, the original 2048 px. The files
 * they replace are deleted. Gives back the new photo's address for the editor to show.
 */
export async function actionCompletePhotoUpload(ctx: SecureContext, formData: FormData) {
  return withValidFormData(
    CompletePhotoSchema,
    formData,
    async ({ completedFiles: [image], original, framing, source }) => {
      let photoSource: PhotoSource | undefined;
      if (source) {
        const account = findLinkedPhoto(ctx.user.linkedAccounts, source);
        if (!account) {
          return badRequest('That account has no picture to use');
        }
        photoSource = { provider: account.provider, savedAt: new Date().toISOString() };
      }
      const backend = new StorageBackend(ctx, [KnownBuckets.hashstore, KnownBuckets.prv]);
      const photo = await readStaged(ctx, backend, image, PHOTO_UPLOAD);
      if (typeof photo === 'string') return badRequest(photo);
      const kept = original
        ? await readStaged(ctx, backend, original, PHOTO_ORIGINAL_UPLOAD, ORIGINAL_SIZE)
        : undefined;
      if (typeof kept === 'string') return badRequest(kept);
      // Each is stored as WebP, named for the image the user staged.
      const path = profilePhotoPath(ctx.user.id, image.md5, 'image/webp')!;
      const originalPath = original ? profileOriginalPath(ctx.user.id, original.md5) : undefined;
      let previous: { photo?: string; original?: string };
      try {
        await backend.provider.writeBuffer(KnownBuckets.prv, path, photo, 'image/webp');
        if (kept && originalPath) {
          await backend.provider.writeBuffer(KnownBuckets.prv, originalPath, kept, 'image/webp');
        }
        previous = await dbSetPhoto(ctx.user.id, {
          photo: path,
          original: originalPath,
          framing,
          source: photoSource,
        });
      } catch (error) {
        console.warn('[profile-photo] storing the photo failed', { userId: ctx.user.id, error });
        return badRequest('The photo couldn’t be stored');
      }
      if (previous.photo !== path) await deletePhoto(ctx, previous.photo, ctx.user.id);
      if (originalPath && previous.original !== originalPath) {
        await deletePhoto(ctx, previous.original, ctx.user.id);
      }
      return { ok: true as const, url: await profilePhotoUrl(ctx, ctx.user.id) };
    },
    { errorFields: { type: 'general' } },
  );
}

/** Removes the photo and its original: from the user, then from storage. */
export async function actionRemovePhoto(ctx: SecureContext) {
  const previous = await dbSetPhoto(ctx.user.id, null);
  await deletePhoto(ctx, previous.photo, ctx.user.id);
  await deletePhoto(ctx, previous.original, ctx.user.id);
  return { ok: true as const };
}
