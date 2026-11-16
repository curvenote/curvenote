/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { FilesStepConfig } from '@curvenote/scms-core';
import { WORK_UPLOAD_CONFIGURATION } from '../works.$workId.upload.$workVersionId/uploadConfig.server';
import { newWorkUploadConfig } from './newWorkUploadConfig.server';

const filesStep: FilesStepConfig = {
  type: 'files',
  title: 'Files',
  certification: 'I confirm these are the files to send to the site.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
    { slot: 'figures', label: 'Figures' },
    { slot: 'tables', label: 'Tables' },
    { slot: 'supplementary', label: 'Supplementary Material' },
  ],
};

describe('newWorkUploadConfig', () => {
  it("starts with the upload page's manuscript, then the Files step's other slots, then other files", () => {
    const config = newWorkUploadConfig(filesStep);
    expect(Object.keys(config)).toEqual([
      'manuscript',
      'figures',
      'tables',
      'supplementary',
      'other',
    ]);
    expect(config.manuscript).toEqual(WORK_UPLOAD_CONFIGURATION.manuscript);
  });

  it('takes any number of files in every other slot, none of them required', () => {
    expect(newWorkUploadConfig(filesStep).figures).toEqual({
      slot: 'figures',
      label: 'Figures',
      optional: true,
      multiple: true,
    });
  });

  it('takes any number of files of any type as other files, before the author picks their slot', () => {
    expect(newWorkUploadConfig(filesStep).other).toEqual({
      slot: 'other',
      label: 'Upload another file',
      description: 'Uploads are added to your work too.',
      optional: true,
      multiple: true,
    });
  });
});
