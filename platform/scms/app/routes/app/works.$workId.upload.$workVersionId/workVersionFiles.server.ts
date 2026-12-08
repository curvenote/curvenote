import type { SecureContext } from '@curvenote/scms-server';
import {
  WorkContext,
  workVersionUploadsStage,
  workVersionUploadsComplete,
  workVersionUploadRemove,
} from '@curvenote/scms-server';
import { data } from 'react-router';
import type { WorkUploadTarget } from './validateUpload.server';
import { validateUploadParams } from './validateUpload.server';

type FilesInput = {
  intent: 'stage' | 'complete' | 'remove';
  slot?: string;
  formData: FormData;
};

export async function handleWorkVersionFiles(
  ctx: SecureContext,
  target: WorkUploadTarget,
  { intent, slot, formData }: FilesInput,
) {
  const { workVersionId } = target;

  if (!slot) {
    return data(
      { error: { type: 'general', message: 'Slot is required for this intent' } },
      { status: 400 },
    );
  }

  const validationResult = await validateUploadParams(target, slot);

  if ('error' in validationResult) {
    return data({ error: validationResult.error }, { status: validationResult.status });
  }
  const { work, uploadConfig, cdn } = validationResult;

  const workContext = new WorkContext(ctx, work);

  try {
    switch (intent) {
      case 'stage':
        return workVersionUploadsStage(workContext, uploadConfig, formData, workVersionId);
      case 'complete':
        return workVersionUploadsComplete(workContext, uploadConfig, formData, workVersionId, cdn);
      case 'remove':
        return workVersionUploadRemove(workContext, formData, workVersionId, cdn);
      default:
        return data(
          { error: { type: 'general', message: `Invalid intent ${intent}` } },
          { status: 400 },
        );
    }
  } catch (error) {
    console.error('Upload action error:', error);
    return data(
      {
        error: {
          type: 'general',
          message: error instanceof Error ? error.message : 'Upload action failed',
        },
      },
      { status: 500 },
    );
  }
}
