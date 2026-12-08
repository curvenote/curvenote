import type { DropTarget, FileUploadConfig } from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { OTHER_FILES_UPLOAD } from './otherFilesUpload';

export function filesDropTarget(
  details: WorkUploadDetails | undefined,
  uploadConfig: Record<string, FileUploadConfig> | undefined,
): DropTarget | undefined {
  if (!details || !uploadConfig) {
    return undefined;
  }
  const uploaded = Object.values(details.metadata.files ?? {}).map(({ path, name, slot, md5 }) => ({
    path,
    name,
    slot,
    md5,
  }));
  return {
    cdnKey: details.cdnKey,
    slots: Object.keys(uploadConfig),
    otherSlot: OTHER_FILES_UPLOAD.slot,
    uploaded,
  };
}
