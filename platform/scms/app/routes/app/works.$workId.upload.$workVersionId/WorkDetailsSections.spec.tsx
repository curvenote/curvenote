// @vitest-environment jsdom
import { act, useState } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { createRoot } from 'react-dom/client';
// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import { encodeFigureLocator } from '@curvenote/scms-core';
import type { WorkUploadDetails } from './loadWorkUploadDetails.server';
import type { WorkDetailsValues } from './WorkDetailsSections';
import { WorkDetailsSections } from './WorkDetailsSections';

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    ...actual,
    MetadataExtractSection: () => null,
    CaptureMetadataSection: () => null,
    ChooseThumbnailSection: () => null,
  };
});

const noPreviews = {
  previewList: [],
  previewFilePaths: [],
  isPreviewsLoading: false,
  previewOverlayMessage: '',
  previewError: null,
  isGeneratingFigures: false,
  figuresFetchFinished: false,
  figuresExtractionSucceededWithNoFigures: false,
  handleRetryPreview: () => {},
  handleRetryFigures: () => {},
  handleSkipFigures: () => {},
};

vi.mock('./useDocumentPreviews', () => ({ useDocumentPreviews: () => noPreviews }));

const details = {
  cdnKey: 'cdn-key',
  metadata: { files: {} },
  title: 'A test work',
  previews: [],
  extractedMetadata: null,
  authorFieldMetadata: { authors: [], affiliations: [] },
  inheritedThumbnail: { key: 'thumbnails/inherited.png', signedUrl: 'https://cdn.test/x.png' },
  hasMetadataExtractScope: true,
} as unknown as WorkUploadDetails;

const MAX_CALLS = 20;

describe('WorkDetailsSections', () => {
  const container = document.createElement('div');
  const root = createRoot(container);

  afterEach(() => {
    act(() => {
      root.unmount();
    });
  });

  it('reports its initial values once to a parent that stores them from an inline onChange', () => {
    const calls: WorkDetailsValues[] = [];

    function Parent() {
      const [, setValues] = useState<WorkDetailsValues | null>(null);
      return (
        <WorkDetailsSections
          details={details}
          onChange={(values) => {
            calls.push(values);
            if (calls.length > MAX_CALLS) {
              throw new Error('onChange keeps firing');
            }
            setValues({ ...values });
          }}
        />
      );
    }

    act(() => {
      root.render(<Parent />);
    });

    expect(calls).toHaveLength(1);
    expect(calls[calls.length - 1]).toEqual({
      authorMetadata: details.authorFieldMetadata,
      thumbnail: encodeFigureLocator('thumbnails/inherited.png'),
    });
  });
});
