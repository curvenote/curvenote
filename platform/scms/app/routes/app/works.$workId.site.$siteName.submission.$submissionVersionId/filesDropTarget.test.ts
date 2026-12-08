/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { FileUploadConfig } from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { filesDropTarget } from './filesDropTarget';

const details = {
  cdnKey: 'cdn_w_4f2a',
  metadata: {
    files: {
      'cdn_w_4f2a/manuscript/nutrition.docx': {
        path: 'cdn_w_4f2a/manuscript/nutrition.docx',
        name: 'nutrition.docx',
        slot: 'manuscript',
        md5: 'a1',
      },
    },
  },
} as unknown as WorkUploadDetails;

const uploadConfig = {
  manuscript: { slot: 'manuscript' },
  figures: { slot: 'figures' },
  other: { slot: 'other' },
} as unknown as Record<string, FileUploadConfig>;

describe('filesDropTarget', () => {
  it("uploads into the work's slots, files with no slot into other files, knowing what is there", () => {
    expect(filesDropTarget(details, uploadConfig)).toEqual({
      cdnKey: 'cdn_w_4f2a',
      slots: ['manuscript', 'figures', 'other'],
      otherSlot: 'other',
      uploaded: [
        {
          path: 'cdn_w_4f2a/manuscript/nutrition.docx',
          name: 'nutrition.docx',
          slot: 'manuscript',
          md5: 'a1',
        },
      ],
    });
  });

  it('takes no drop while the files cannot change', () => {
    expect(filesDropTarget(undefined, uploadConfig)).toBeUndefined();
  });
});
