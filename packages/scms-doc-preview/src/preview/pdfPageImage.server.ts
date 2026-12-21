/**
 * Render the first page of a PDF to a webp image for the upload preview.
 *
 * pdfjs draws through @napi-rs/canvas. Its own Node canvas factory loads canvas with
 * `createRequire`, which Vercel's file tracing cannot follow, so we pass a factory built
 * on {@link loadNodeCanvas} instead.
 *
 * pdfjs reads standard font and CMap data from disk to draw text in fonts a PDF does not
 * embed. The build copies both folders next to dist/index.js
 * (scripts/copy-pdfjs-assets.mjs), where the literal `new URL(..., import.meta.url)`
 * references below let Vercel's file tracing include them. Running from source (tests),
 * they are read from pdfjs-dist directly.
 */

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Canvas, SKRSContext2D } from '@napi-rs/canvas';
import {
  loadNodeCanvas,
  loadPdfJs,
  PDFJS_SECURITY_OPTIONS,
  type NodeCanvasModule,
} from './pdfJsUtils.server.js';

/** Width (px) of the rendered first-page image. */
export const PDF_PAGE_IMAGE_WIDTH = 1000;

/** Height cap (px) so unusually tall pages (posters, scrolls) stay a reasonable size. */
export const PDF_PAGE_IMAGE_MAX_HEIGHT = 2000;

const PDF_PAGE_IMAGE_WEBP_QUALITY = 80;

export interface PdfPageImage {
  data: Buffer;
  width: number;
  height: number;
}

function pdfjsAssetDir(bundled: URL, name: 'standard_fonts' | 'cmaps'): string {
  const bundledPath = fileURLToPath(bundled);
  if (existsSync(bundledPath)) return bundledPath;
  const require = createRequire(import.meta.url);
  return `${join(dirname(require.resolve('pdfjs-dist/package.json')), name)}/`;
}

const STANDARD_FONT_DATA_DIR = pdfjsAssetDir(
  new URL('./pdfjs-assets/standard_fonts/', import.meta.url),
  'standard_fonts',
);
const CMAP_DIR = pdfjsAssetDir(new URL('./pdfjs-assets/cmaps/', import.meta.url), 'cmaps');

type CanvasAndContext = { canvas: Canvas | null; context: SKRSContext2D | null };

/** A pdfjs CanvasFactory (same contract as its built-in one) on our own canvas module. */
function canvasFactoryFor(canvasModule: NodeCanvasModule) {
  return class NapiCanvasFactory {
    create(width: number, height: number): CanvasAndContext {
      if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
      const canvas = canvasModule.createCanvas(width, height);
      return { canvas, context: canvas.getContext('2d') };
    }

    reset({ canvas }: CanvasAndContext, width: number, height: number): void {
      if (!canvas) throw new Error('Canvas is not specified');
      if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
      canvas.width = width;
      canvas.height = height;
    }

    getNoAlphaContext(canvas: Canvas): SKRSContext2D {
      return canvas.getContext('2d', { alpha: false });
    }

    destroy(canvasAndContext: CanvasAndContext): void {
      if (!canvasAndContext.canvas) throw new Error('Canvas is not specified');
      canvasAndContext.canvas.width = 0;
      canvasAndContext.canvas.height = 0;
      canvasAndContext.canvas = null;
      canvasAndContext.context = null;
    }
  };
}

/** Render page 1 of a PDF as a webp, {@link PDF_PAGE_IMAGE_WIDTH} px wide. */
export async function renderPdfFirstPageImage(arrayBuffer: ArrayBuffer): Promise<PdfPageImage> {
  const [pdfjs, canvasModule] = await Promise.all([loadPdfJs(), loadNodeCanvas()]);
  // pdfjs transfers (detaches) the bytes it is given; copy so the caller's buffer stays usable.
  const loadingTask = pdfjs.getDocument({
    ...PDFJS_SECURITY_OPTIONS,
    data: new Uint8Array(arrayBuffer.slice(0)),
    verbosity: 0,
    CanvasFactory: canvasFactoryFor(canvasModule),
    standardFontDataUrl: STANDARD_FONT_DATA_DIR,
    cMapUrl: CMAP_DIR,
    cMapPacked: true,
  });
  const pdfDocument = await loadingTask.promise;
  try {
    const page = await pdfDocument.getPage(1);
    const unscaled = page.getViewport({ scale: 1 });
    const scale = Math.min(
      PDF_PAGE_IMAGE_WIDTH / unscaled.width,
      PDF_PAGE_IMAGE_MAX_HEIGHT / unscaled.height,
    );
    const viewport = page.getViewport({ scale });
    const width = Math.ceil(viewport.width);
    const height = Math.ceil(viewport.height);
    const canvas = canvasModule.createCanvas(width, height);
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
    const data = await canvas.encode('webp', PDF_PAGE_IMAGE_WEBP_QUALITY);
    return { data, width, height };
  } finally {
    await loadingTask.destroy();
  }
}
