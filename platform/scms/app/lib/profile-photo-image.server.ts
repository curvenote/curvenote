/** The largest side of a stored profile photo, in pixels: what the image editor saves. */
export const PHOTO_SIZE = 256;

/** The largest side of a photo's stored original, kept to reframe it. */
export const ORIGINAL_SIZE = 2048;

/**
 * The most pixels a photo may have to be read: about 16 megapixels, or 64 MB once decoded.
 * The upload limit is on the file, and a large plain image compresses to almost nothing,
 * so this keeps a small file from taking a serverless function's memory.
 */
export const MAX_INPUT_PIXELS = 4096 * 4096;

/**
 * An image as it's stored: a WebP no bigger than `size` (the photo's {@link PHOTO_SIZE}, or
 * {@link ORIGINAL_SIZE} for its original), turned upright, with its metadata (camera, location)
 * dropped. Whatever the browser sent (Safari's editor saves PNG, an upload that skipped the
 * editor can be any size up to the limit), every image ends up small.
 */
export async function optimizePhoto(image: Buffer, size = PHOTO_SIZE): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  return sharp(image, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}
