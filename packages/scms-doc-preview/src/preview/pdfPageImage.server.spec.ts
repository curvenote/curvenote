// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { minimalPdf } from './__fixtures__/minimalPdf.js';
import { PDF_PAGE_IMAGE_WIDTH, renderPdfFirstPageImage } from './pdfPageImage.server.js';

/** Pixels darker than mid-grey: zero for a blank page, many once text is drawn. */
async function darkPixelCount(webp: Buffer): Promise<number> {
  const { data } = await sharp(webp).greyscale().raw().toBuffer({ resolveWithObject: true });
  let count = 0;
  for (const value of data) if (value < 128) count += 1;
  return count;
}

describe('renderPdfFirstPageImage', () => {
  it('renders the first page as a webp at the preview width, keeping the aspect ratio', async () => {
    const image = await renderPdfFirstPageImage(minimalPdf('Hello preview'));
    const meta = await sharp(image.data).metadata();
    expect(meta.format).toBe('webp');
    expect(image.width).toBe(PDF_PAGE_IMAGE_WIDTH);
    expect(meta.width).toBe(image.width);
    // US Letter is 612 x 792 points.
    expect(image.height).toBe(Math.ceil((792 * PDF_PAGE_IMAGE_WIDTH) / 612));
    expect(meta.height).toBe(image.height);
  });

  // The fixture's Helvetica is not embedded, so this only draws when pdfjs can read its
  // standard font data from disk.
  it('draws text in non-embedded standard fonts', async () => {
    const blank = await renderPdfFirstPageImage(minimalPdf(''));
    const withText = await renderPdfFirstPageImage(minimalPdf('Hello preview'));
    expect(await darkPixelCount(blank.data)).toBe(0);
    expect(await darkPixelCount(withText.data)).toBeGreaterThan(100);
  });

  it('leaves the input buffer usable for the other preview parsers', async () => {
    const arrayBuffer = minimalPdf('Hello preview');
    const byteLength = arrayBuffer.byteLength;
    await renderPdfFirstPageImage(arrayBuffer);
    expect(arrayBuffer.byteLength).toBe(byteLength);
  });
});
