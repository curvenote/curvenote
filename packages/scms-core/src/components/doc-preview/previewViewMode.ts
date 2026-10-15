import type { DocumentPreviewItem } from '../../utils/documentPreviewTypes.js';

/** How a preview shows a file: its rendered first page, the extracted text, or the raw AST. */
export type PreviewViewMode = 'image' | 'text' | 'ast';

/** The views a preview offers; the page image only when one was rendered and signed. */
export function previewViewModes(item: DocumentPreviewItem | undefined): PreviewViewMode[] {
  return item?.pageImage?.signedUrl ? ['image', 'text', 'ast'] : ['text', 'ast'];
}

/** The chosen view where the preview offers it, otherwise the extracted text. */
export function effectivePreviewViewMode(
  mode: PreviewViewMode,
  item: DocumentPreviewItem | undefined,
): PreviewViewMode {
  return previewViewModes(item).includes(mode) ? mode : 'text';
}
