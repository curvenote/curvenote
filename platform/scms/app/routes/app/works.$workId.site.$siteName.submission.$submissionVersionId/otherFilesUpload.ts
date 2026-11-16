import type { FileUploadConfig } from '@curvenote/scms-core';

export const OTHER_FILES_UPLOAD: FileUploadConfig = {
  slot: 'other',
  label: 'Upload another file',
  description: 'Uploads are added to your work too.',
  optional: true,
  multiple: true,
};
