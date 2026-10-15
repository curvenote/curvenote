/**
 * Copy pdfjs-dist's standard font and CMap data next to dist/index.js.
 *
 * pdfjs reads these from disk to draw text in fonts a PDF does not embed. Copied into
 * dist, they are referenced from the bundle with `new URL(..., import.meta.url)`, which
 * Vercel's file tracing follows (see src/preview/pdfPageImage.server.ts).
 */
import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'pdfjs-assets');

rmSync(outDir, { recursive: true, force: true });
for (const name of ['standard_fonts', 'cmaps']) {
  cpSync(join(pdfjsRoot, name), join(outDir, name), { recursive: true, dereference: true });
}
console.log(`Copied pdfjs standard_fonts and cmaps to ${outDir}`);
