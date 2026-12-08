/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FileUploadConfig } from '@curvenote/scms-core';

const { dbGetWork, updateWorkVersionTitle, workVersionUploadsStage } = vi.hoisted(() => ({
  dbGetWork: vi.fn(),
  updateWorkVersionTitle: vi.fn(),
  workVersionUploadsStage: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async () => ({
  works: { dbGetWork },
  withValidFormData: vi.fn(async (schema, formData, callback) => callback(schema.parse(formData))),
  isAuthorLookupIntent: vi.fn(() => false),
  answerAuthorLookup: vi.fn(),
  WorkContext: vi.fn(),
  workVersionUploadsStage,
  workVersionUploadsComplete: vi.fn(),
  workVersionUploadRemove: vi.fn(),
  updateWorkVersionTitle,
  updateWorkVersionAuthors: vi.fn(),
  updateWorkVersionAuthorMetadata: vi.fn(),
}));

vi.mock('@curvenote/scms-core', async () => ({
  scopes: { app: { works: { metadataExtract: 'app:works:metadataExtract' } } },
}));

vi.mock('./docPreview.server', () => ({}));
vi.mock('./extractionSource.server', () => ({}));

const { handleWorkVersionEdit } = await import('./workVersionEdit.server');

const target = {
  workId: 'work-1',
  workVersionId: 'wv-1',
  uploadConfig: { manuscript: { slot: 'manuscript' } as FileUploadConfig },
};

function formDataOf(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe('handleWorkVersionEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbGetWork.mockResolvedValue({
      id: 'work-1',
      versions: [{ id: 'wv-1', draft: true, cdn: 'cdn-1' }],
    });
  });

  it('refuses to stage a slot that is not in the target upload configuration', async () => {
    const response = await handleWorkVersionEdit(
      { user: { id: 'user-1' } } as never,
      target,
      formDataOf({ intent: 'stage', slot: 'supplement' }),
    );

    expect(response).toMatchObject({
      init: { status: 400 },
      data: {
        error: {
          type: 'general',
          message: 'Invalid slot supplement provided',
          details: { slot: 'supplement', configuredSlots: ['manuscript'] },
        },
      },
    });
    expect(workVersionUploadsStage).not.toHaveBeenCalled();
  });

  it('updates the title of the target work version', async () => {
    await handleWorkVersionEdit(
      { user: { id: 'user-1' } } as never,
      target,
      formDataOf({ intent: 'update-title', title: 'A new title' }),
    );

    expect(updateWorkVersionTitle).toHaveBeenCalledWith('wv-1', 'A new title');
  });
});
