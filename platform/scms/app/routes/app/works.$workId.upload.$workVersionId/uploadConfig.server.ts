import type { FileUploadConfig } from '@curvenote/scms-core';
import {
  MANUSCRIPT_SLOT,
  MANUSCRIPT_UPLOAD_ACCEPT,
  MANUSCRIPT_UPLOAD_MIME_TYPES,
} from '@curvenote/scms-core';

export const WORK_UPLOAD_CONFIGURATION: Record<string, FileUploadConfig> = {
  manuscript: {
    slot: MANUSCRIPT_SLOT,
    label: 'Manuscript',
    icon: 'file',
    description: 'Upload a manuscript file (.docx or .pdf), up to 100 MB',
    optional: false,
    multiple: false,
    maxFiles: 1,
    accept: MANUSCRIPT_UPLOAD_ACCEPT,
    mimeTypes: [...MANUSCRIPT_UPLOAD_MIME_TYPES],
    maxTotalSize: 100 * 1024 * 1024, // 100 MB total across slot
    hideFileCount: false,
    requireLabel: false,
  },
};
