/**
 * The upload commit and stage bounds live in `@curvenote/common`: the routes and their
 * upload clients must agree on one contract, so the constants are defined there and re-exported
 * here beside the other API limits.
 */
export {
  MAX_UPLOAD_COMMIT_FILES,
  chunkUploadCommitFiles,
  MAX_UPLOAD_STAGE_FILES,
  chunkUploadStageFiles,
  MAX_UPLOAD_FILE_PATH_LENGTH,
  MAX_UPLOAD_CONTENT_TYPE_LENGTH,
} from '@curvenote/common';
