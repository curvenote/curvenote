import { getFilesForSlot } from '@curvenote/scms-core';
import { WORK_UPLOAD_CONFIGURATION } from './uploadConfig.server';

export function extractionSourcePath(metadata: unknown, requested?: string): string | undefined {
  if (requested) {
    return requested;
  }
  return getFilesForSlot(metadata, WORK_UPLOAD_CONFIGURATION.manuscript.slot)[0]?.path;
}
