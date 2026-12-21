/**
 * Shared pdfjs-dist loader for upload preview helpers (text + figure extraction).
 *
 * pdfjs-dist evaluates `new DOMMatrix()` at module load time in Node. We install
 * @napi-rs/canvas polyfills before the first import. Load canvas with a literal
 * `import()`: Vercel's file tracing (@vercel/nft) follows that into the native addon,
 * but not a `createRequire(import.meta.url)` require, which left canvas out of the
 * serverless bundle.
 *
 * In Node, pdfjs uses a "fake worker" that dynamically imports pdf.worker.mjs.
 * Statically import the worker here and expose it on globalThis.pdfjsWorker so
 * bundlers trace the worker file and pdfjs does not resolve it from node_modules
 * at runtime (which fails on Vercel when the worker is not copied).
 */

import type * as NapiCanvas from '@napi-rs/canvas';
import * as pdfjsWorkerModule from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

declare global {
  // pdfjs-dist reads this in Node to avoid dynamic worker import.
  // eslint-disable-next-line no-var
  var pdfjsWorker: typeof pdfjsWorkerModule | undefined;
}

let pdfJsModulePromise: ReturnType<typeof importPdfJsModule> | null = null;

export type NodeCanvasModule = typeof NapiCanvas;

/**
 * Legacy pdf.js 4.x hardening: CVE-2024-4367 reached JavaScript evaluation through a
 * crafted font when this was on. pdf.js 5 removed that evaluator (and the option), so
 * current versions ignore this; spread it into every document load for any older copy.
 */
export const PDFJS_SECURITY_OPTIONS = { isEvalSupported: false } as const;

let nodeCanvasPromise: Promise<NodeCanvasModule> | null = null;

/** Load @napi-rs/canvas through a literal `import()`, which Vercel's file tracing follows. */
export function loadNodeCanvas(): Promise<NodeCanvasModule> {
  if (!nodeCanvasPromise) {
    nodeCanvasPromise = import('@napi-rs/canvas').then(
      (mod) =>
        (mod as unknown as { default?: NodeCanvasModule }).default ??
        (mod as unknown as NodeCanvasModule),
    );
  }
  return nodeCanvasPromise;
}

async function importPdfJsModule() {
  return import('pdfjs-dist/legacy/build/pdf.mjs');
}

/**
 * Install DOMMatrix / ImageData / Path2D globals required by pdfjs-dist in Node.
 * Safe to call multiple times; no-op when globals are already present.
 */
export async function installPdfJsNodeGlobals(): Promise<void> {
  if (globalThis.DOMMatrix && globalThis.ImageData && globalThis.Path2D) return;

  const canvas = (await loadNodeCanvas()) as unknown as {
    DOMMatrix?: typeof globalThis.DOMMatrix;
    ImageData?: typeof globalThis.ImageData;
    Path2D?: typeof globalThis.Path2D;
  };

  if (!globalThis.DOMMatrix && canvas.DOMMatrix) {
    globalThis.DOMMatrix = canvas.DOMMatrix;
  }
  if (!globalThis.ImageData && canvas.ImageData) {
    globalThis.ImageData = canvas.ImageData;
  }
  if (!globalThis.Path2D && canvas.Path2D) {
    globalThis.Path2D = canvas.Path2D;
  }

  if (!globalThis.DOMMatrix) {
    throw new Error(
      'pdfjs-dist requires DOMMatrix in Node. Install @napi-rs/canvas and ensure it is bundled for deployment.',
    );
  }

  try {
    if (!globalThis.navigator?.language) {
      globalThis.navigator = {
        language: 'en-US',
        platform: '',
        userAgent: '',
      } as Navigator;
    }
  } catch {
    // Node 22+ may expose a read-only navigator global; pdfjs only needs it for locale hints.
  }
}

/** Register the worker handler for pdfjs Node fake-worker mode. */
export function installPdfJsWorkerGlobal(): void {
  if (globalThis.pdfjsWorker?.WorkerMessageHandler) return;
  globalThis.pdfjsWorker = pdfjsWorkerModule;
}

export async function loadPdfJs() {
  await installPdfJsNodeGlobals();
  installPdfJsWorkerGlobal();

  if (!pdfJsModulePromise) {
    pdfJsModulePromise = importPdfJsModule();
  }
  return pdfJsModulePromise;
}
