import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
// eslint-disable-next-line import/no-extraneous-dependencies
import { nodeFileTrace } from '@vercel/nft';
// eslint-disable-next-line import/no-extraneous-dependencies
import ts from 'typescript';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it } from 'vitest';
import { installPdfJsNodeGlobals, installPdfJsWorkerGlobal } from './pdfJsUtils.server.js';

describe('installPdfJsNodeGlobals', () => {
  const saved = {
    DOMMatrix: globalThis.DOMMatrix,
    ImageData: globalThis.ImageData,
    Path2D: globalThis.Path2D,
  };

  afterEach(() => {
    globalThis.DOMMatrix = saved.DOMMatrix;
    globalThis.ImageData = saved.ImageData;
    globalThis.Path2D = saved.Path2D;
  });

  it('installs DOMMatrix and related globals from @napi-rs/canvas', async () => {
    globalThis.DOMMatrix = undefined as unknown as typeof globalThis.DOMMatrix;
    globalThis.ImageData = undefined as unknown as typeof globalThis.ImageData;
    globalThis.Path2D = undefined as unknown as typeof globalThis.Path2D;

    await installPdfJsNodeGlobals();

    expect(globalThis.DOMMatrix).toBeDefined();
    expect(globalThis.ImageData).toBeDefined();
    expect(globalThis.Path2D).toBeDefined();
    expect(new globalThis.DOMMatrix()).toBeInstanceOf(globalThis.DOMMatrix);
  });
});

describe('installPdfJsWorkerGlobal', () => {
  it('exposes WorkerMessageHandler for pdfjs fake-worker mode', () => {
    const previous = globalThis.pdfjsWorker;
    globalThis.pdfjsWorker = undefined;

    installPdfJsWorkerGlobal();

    expect(globalThis.pdfjsWorker?.WorkerMessageHandler).toBeTypeOf('function');

    globalThis.pdfjsWorker = previous;
  });
});

// Vercel packages a serverless function from what @vercel/nft traces. A canvas load nft
// cannot follow leaves the native addon out of the deploy and every PDF preview fails
// there while passing locally.
describe('Vercel file tracing of the pdfjs loader', () => {
  it('includes @napi-rs/canvas with its native addon, and the pdfjs worker', async () => {
    const sourcePath = fileURLToPath(new URL('./pdfJsUtils.server.ts', import.meta.url));
    const { fileList } = await nodeFileTrace([sourcePath], {
      base: fileURLToPath(new URL('../../../../..', import.meta.url)),
      readFile: async (path) => {
        // Null for a missing file, as nft's own reader gives: it looks in every node_modules
        const source = await readFile(path, 'utf8').catch(() => null);
        if (source === null || path !== sourcePath) return source;
        return ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText;
      },
    });
    const files = [...fileList];
    expect(files.some((file) => /@napi-rs\/canvas\/index\.js$/.test(file))).toBe(true);
    expect(files.some((file) => /@napi-rs\/canvas-[^/]+\/[^/]+\.node$/.test(file))).toBe(true);
    expect(files.some((file) => /pdfjs-dist\/legacy\/build\/pdf\.worker\.mjs$/.test(file))).toBe(
      true,
    );
  }, 60_000);
});
