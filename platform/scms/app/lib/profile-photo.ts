import type { FileUploadConfig } from '@curvenote/scms-core';

export const LINKED_PHOTO_UNAVAILABLE = 'We couldn’t get that photo. Try again, or choose one.';

/** The profile photo's upload: one image, which the editor saves as a 256 px square. */
export const PHOTO_UPLOAD: FileUploadConfig = {
  slot: 'user-profile-photo',
  label: 'Profile photo',
  description: 'Your picture on your account',
  optional: true,
  multiple: false,
  ignoreDuplicates: true,
  accept: 'image/*',
  mimeTypes: ['image/webp', 'image/png', 'image/jpeg'],
  maxSize: 512 * 1024,
};

/**
 * The photo as it was chosen, kept to reframe it later: at most 2048 px on its long side
 * (the editor shrinks it), WebP, JPEG or PNG. PNG is what Safari sends for a PNG, hence room.
 */
export const PHOTO_ORIGINAL_UPLOAD: FileUploadConfig = {
  slot: 'user-profile-photo-original',
  label: 'Profile photo original',
  description: 'Your picture as you chose it, to reframe',
  optional: true,
  multiple: false,
  ignoreDuplicates: true,
  accept: 'image/*',
  mimeTypes: ['image/webp', 'image/png', 'image/jpeg'],
  maxSize: 10 * 1024 * 1024,
};

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/**
 * A user's own files live under one reserved prefix in the private bucket, `users/<userId>/`,
 * and their profile's under `users/<userId>/profile/`, so more profile files can join the photo.
 */
export function userProfilePrefix(userId: string) {
  return `users/${userId}/profile/`;
}

/**
 * Where a photo is stored: `users/<userId>/profile/<md5>/photo.<ext>`. A new photo gets a new
 * path, so a cached copy of the old one is never shown. Undefined for a type we don't take.
 */
export function profilePhotoPath(userId: string, md5: string, contentType: string) {
  const ext = EXTENSIONS[contentType];
  return ext ? `${userProfilePrefix(userId)}${md5}/photo.${ext}` : undefined;
}

/** Where a photo's original is stored: `users/<userId>/profile/<md5>/original.webp`. */
export function profileOriginalPath(userId: string, md5: string) {
  return `${userProfilePrefix(userId)}${md5}/original.webp`;
}

/** Whether a path is one of this user's profile files. */
export function isProfilePath(path: string, userId: string) {
  const prefix = userProfilePrefix(userId);
  return path.length > prefix.length && path.startsWith(prefix) && !path.split('/').includes('..');
}

/**
 * The image type its first bytes say it is (WebP, PNG or JPEG), or undefined for anything else.
 * A file's declared type is only a claim; this is what's in it.
 */
export function imageTypeOf(bytes: Uint8Array) {
  const at = (offset: number, sig: number[]) => sig.every((b, i) => bytes[offset + i] === b);
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  // RIFF....WEBP
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return undefined;
}
