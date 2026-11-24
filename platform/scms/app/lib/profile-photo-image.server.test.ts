/* eslint-disable import/no-extraneous-dependencies */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { imageTypeOf } from './profile-photo';
import { ORIGINAL_SIZE, PHOTO_SIZE, optimizePhoto } from './profile-photo-image.server';

/** A noisy image, like a photo: it doesn't compress to nothing. */
function noise(width: number, height: number, channels: 3 | 4 = 3) {
  const pixels = Buffer.alloc(width * height * channels);
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i * 7919) % 251;
  return sharp(pixels, { raw: { width, height, channels } });
}

describe('optimizePhoto', () => {
  it('stores any photo as a WebP no bigger than the editor saves', async () => {
    const png = await noise(1024, 1024).png().toBuffer();
    const photo = await optimizePhoto(png);
    expect(imageTypeOf(photo)).toBe('image/webp');
    const { width, height } = await sharp(photo).metadata();
    expect([width, height]).toEqual([PHOTO_SIZE, PHOTO_SIZE]);
    expect(photo.length).toBeLessThan(png.length);
  });

  it('keeps an original at most 2048 px on its long side, keeping its shape', async () => {
    const big = await noise(3000, 1500).jpeg().toBuffer();
    const original = await optimizePhoto(big, ORIGINAL_SIZE);
    expect(imageTypeOf(original)).toBe('image/webp');
    const { width, height } = await sharp(original).metadata();
    expect([width, height]).toEqual([2048, 1024]);
  });

  it('keeps a small photo’s size', async () => {
    const photo = await optimizePhoto(await noise(64, 64).png().toBuffer());
    const { width, height } = await sharp(photo).metadata();
    expect([width, height]).toEqual([64, 64]);
  });

  it('keeps a transparent background', async () => {
    const photo = await optimizePhoto(await noise(32, 32, 4).png().toBuffer());
    expect((await sharp(photo).metadata()).hasAlpha).toBe(true);
  });

  it('refuses an image with more pixels than it can safely read, however small the file', async () => {
    const plain = await sharp({
      create: { width: 5000, height: 5000, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    expect(plain.length).toBeLessThan(512 * 1024);
    await expect(optimizePhoto(plain)).rejects.toThrow(/pixel limit/i);
  });

  it('turns the photo the way its camera said, then drops its metadata', async () => {
    // A landscape JPEG whose EXIF says "rotate 90°" to show it upright.
    const jpeg = await noise(200, 100)
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Artist: 'Someone' } } })
      .toBuffer();
    const photo = await optimizePhoto(jpeg);
    const meta = await sharp(photo).metadata();
    expect([meta.width, meta.height]).toEqual([100, 200]);
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });
});
