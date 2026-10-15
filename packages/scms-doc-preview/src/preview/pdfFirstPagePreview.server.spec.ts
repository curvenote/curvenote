// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { OfficeContentNode } from 'officeparser';
import {
  isPdfFastPathTextSufficient,
  parsePdfFirstPagePreview,
  PDF_FAST_PATH_MIN_TEXT_LENGTH,
} from './pdfFirstPagePreview.server.js';
import { parseOfficeFromBuffer } from './parseOfficeFromBuffer.server.js';
import { minimalPdf } from './__fixtures__/minimalPdf.js';
import type { PreviewAstData } from './previewAstUtils.server.js';

function pagePreview(text: string): PreviewAstData {
  return {
    type: 'pdf',
    metadata: { pages: 1 },
    content: [
      {
        type: 'page',
        children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
        metadata: { pageNumber: 1 },
      } as OfficeContentNode,
    ],
    wasTruncated: false,
  };
}

describe('parsePdfFirstPagePreview', () => {
  it('extracts first-page text', async () => {
    const ast = await parsePdfFirstPagePreview(minimalPdf('Hello preview'));
    expect(JSON.stringify(ast.content)).toContain('Hello preview');
  });

  // pdfjs transfers the bytes it is given; the phase-A officeparser fallback reuses the
  // same buffer when the fast path finds too little text.
  it('leaves the input buffer usable for the officeparser fallback', async () => {
    const arrayBuffer = minimalPdf('Short');
    const byteLength = arrayBuffer.byteLength;
    const fastAst = await parsePdfFirstPagePreview(arrayBuffer);
    expect(isPdfFastPathTextSufficient(fastAst)).toBe(false);
    expect(arrayBuffer.byteLength).toBe(byteLength);
    const fallbackAst = await parseOfficeFromBuffer(arrayBuffer, 'manuscript.pdf');
    expect(JSON.stringify(fallbackAst.content)).toContain('Short');
  });
});

describe('isPdfFastPathTextSufficient', () => {
  it('returns true when text meets the minimum threshold', () => {
    expect(
      isPdfFastPathTextSufficient(pagePreview('A'.repeat(PDF_FAST_PATH_MIN_TEXT_LENGTH))),
    ).toBe(true);
  });

  it('returns false when text is below the minimum threshold', () => {
    expect(isPdfFastPathTextSufficient(pagePreview('short'))).toBe(false);
    expect(isPdfFastPathTextSufficient(pagePreview(''))).toBe(false);
  });
});
