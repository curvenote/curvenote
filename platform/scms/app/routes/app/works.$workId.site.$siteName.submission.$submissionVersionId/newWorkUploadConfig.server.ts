import type { FileUploadConfig, FilesStepConfig } from '@curvenote/scms-core';
import { WORK_UPLOAD_CONFIGURATION } from '../works.$workId.upload.$workVersionId/uploadConfig.server';
import { OTHER_FILES_UPLOAD } from './otherFilesUpload';

export function newWorkUploadConfig(step: FilesStepConfig): Record<string, FileUploadConfig> {
  const { manuscript } = WORK_UPLOAD_CONFIGURATION;
  const otherSlots = step.slots
    .filter(({ slot }) => slot !== manuscript.slot)
    .map((entry): [string, FileUploadConfig] => [
      entry.slot,
      { ...entry, optional: true, multiple: true },
    ]);
  return {
    manuscript,
    ...Object.fromEntries(otherSlots),
    [OTHER_FILES_UPLOAD.slot]: OTHER_FILES_UPLOAD,
  };
}
