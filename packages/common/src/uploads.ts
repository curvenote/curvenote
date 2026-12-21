/**
 * Bound for `POST /v1/uploads/commit`, shared by the route and its upload clients so
 * they agree on one contract. Every entry in `files` costs a staged-object HEAD check and then
 * a copy into the CDN, so an uncapped array is an unbounded storage fan-out per request. 4096
 * is generous for real deploys — a large static site — and clients that hold more files commit
 * them over several requests.
 */
export const MAX_UPLOAD_COMMIT_FILES = 4096;

/**
 * Slices a commit's `files` into request-sized chunks (see `MAX_UPLOAD_COMMIT_FILES`).
 * `POST /v1/uploads/commit` is self-contained per request — sequential commits of disjoint
 * subsets land the same files under the key — so a client chunks rather than being rejected.
 * An empty array still yields one (empty) chunk: the commit request itself counts as job
 * activity, so even a commit with nothing to copy must reach the server.
 */
export function chunkUploadCommitFiles<T>(files: T[], size = MAX_UPLOAD_COMMIT_FILES): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < files.length; i += size) chunks.push(files.slice(i, i + size));
  return chunks.length > 0 ? chunks : [[]];
}

/**
 * The same bound for `POST /v1/uploads/stage`: every entry in `files` costs a
 * staged-object HEAD check and a presigned URL per miss — the same unbounded storage fan-out
 * per request on the sibling route. A deploy with more files stages in more than one request.
 */
export const MAX_UPLOAD_STAGE_FILES = 4096;

/**
 * Bounds for individual file metadata in upload stage and commit requests. These leave room for
 * legitimate static-site paths and media types while stopping small requests from carrying
 * oversized field values; storage key validity remains the commit path's own check.
 */
export const MAX_UPLOAD_FILE_PATH_LENGTH = 1024;
export const MAX_UPLOAD_CONTENT_TYPE_LENGTH = 255;

/**
 * Slices a stage request's `files` into request-sized chunks (see `MAX_UPLOAD_STAGE_FILES`).
 * Each chunk answers the `cdnKey` the first request minted, and the caller passes it back on the
 * next chunks so the whole deploy still commits under one key. An empty array still yields one
 * (empty) chunk, matching a stage call that had nothing to stage.
 */
export function chunkUploadStageFiles<T>(files: T[], size = MAX_UPLOAD_STAGE_FILES): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < files.length; i += size) chunks.push(files.slice(i, i + size));
  return chunks.length > 0 ? chunks : [[]];
}
