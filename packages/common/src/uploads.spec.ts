/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, test } from 'vitest';
import {
  MAX_UPLOAD_COMMIT_FILES,
  MAX_UPLOAD_STAGE_FILES,
  chunkUploadCommitFiles,
  chunkUploadStageFiles,
} from './uploads.js';

describe('chunkUploadCommitFiles', () => {
  test('one chunk at or under the cap', () => {
    const files = Array.from({ length: MAX_UPLOAD_COMMIT_FILES }, (_, i) => i);
    const chunks = chunkUploadCommitFiles(files);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(MAX_UPLOAD_COMMIT_FILES);
  });

  test('splits over the cap, keeping every file in order', () => {
    const files = Array.from({ length: MAX_UPLOAD_COMMIT_FILES * 2 + 1 }, (_, i) => i);
    const chunks = chunkUploadCommitFiles(files);
    expect(chunks).toHaveLength(3);
    expect(chunks[2]).toHaveLength(1);
    expect(chunks.flat()).toEqual(files);
  });

  test('an empty commit still sends one request (it counts as job activity)', () => {
    expect(chunkUploadCommitFiles([])).toEqual([[]]);
  });
});

describe('chunkUploadStageFiles', () => {
  test('one chunk at or under the cap', () => {
    const files = Array.from({ length: MAX_UPLOAD_STAGE_FILES }, (_, i) => i);
    expect(chunkUploadStageFiles(files)).toEqual([files]);
  });

  test('splits over the cap, keeping every file in order', () => {
    const files = Array.from({ length: MAX_UPLOAD_STAGE_FILES * 2 + 1 }, (_, i) => i);
    const chunks = chunkUploadStageFiles(files);
    expect(chunks).toHaveLength(3);
    expect(chunks[2]).toHaveLength(1);
    expect(chunks.flat()).toEqual(files);
  });

  test('an empty stage still sends one request', () => {
    expect(chunkUploadStageFiles([])).toEqual([[]]);
  });
});
