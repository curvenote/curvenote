// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { DocumentPreviewItem } from '../../utils/documentPreviewTypes.js';
import { effectivePreviewViewMode, previewViewModes } from './previewViewMode.js';

function preview(pageImage?: DocumentPreviewItem['pageImage']): DocumentPreviewItem {
  return {
    path: 'manuscript.pdf',
    data: { name: 'manuscript.pdf' } as DocumentPreviewItem['data'],
    ast: { type: 'pdf', metadata: {}, content: [], wasTruncated: false },
    figures: [],
    pageImage,
  };
}

const signedPageImage = { key: 'k', width: 1000, height: 1294, signedUrl: 'https://cdn/k' };

describe('previewViewModes', () => {
  it('offers image, text and AST when the page image is signed', () => {
    expect(previewViewModes(preview(signedPageImage))).toEqual(['image', 'text', 'ast']);
  });

  it('offers text and AST without a page image, or when it could not be signed', () => {
    expect(previewViewModes(preview())).toEqual(['text', 'ast']);
    expect(previewViewModes(preview({ key: 'k', width: 1, height: 1 }))).toEqual(['text', 'ast']);
    expect(previewViewModes(undefined)).toEqual(['text', 'ast']);
  });
});

describe('effectivePreviewViewMode', () => {
  it('keeps the chosen view when the preview offers it', () => {
    expect(effectivePreviewViewMode('image', preview(signedPageImage))).toBe('image');
    expect(effectivePreviewViewMode('ast', preview())).toBe('ast');
  });

  it('falls back to text when there is no page image', () => {
    expect(effectivePreviewViewMode('image', preview())).toBe('text');
  });
});
