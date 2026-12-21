# @curvenote/scms-tasks

## 0.39.0

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `POST /v1/uploads/commit` caps its `files` array at `MAX_UPLOAD_COMMIT_FILES` (4096, exported from `@curvenote/common`): each entry costs a staged-object HEAD check and a copy into the CDN, so an uncapped array was an unbounded storage fan-out per request. `POST /v1/uploads/stage` gets the same bound (`MAX_UPLOAD_STAGE_FILES`, 4096): each entry costs a HEAD check and a presigned URL per miss. Over the cap either request is a 400 before any storage call. The CLI and the task converter commit a larger deploy in chunks (`chunkUploadCommitFiles`) and stage it in chunks too (`chunkUploadStageFiles`): `POST /v1/uploads/stage` takes an optional `cdnKey`, and the clients send back the key the first chunk minted, so the whole deploy still commits under one key.

- Updated dependencies:
  - @curvenote/common@0.14.1

## 0.38.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.14.0

## 0.37.0

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Workers get their identity token for the job token exchange from the metadata server's `instance/service-accounts/default/identity` path. The old path answered 404 on Cloud Run, so every exchange failed.

- Updated dependencies:
  - @curvenote/common@0.13.1

## 0.36.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.13.0

## 0.35.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.12.0

## 0.34.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.11.1

## 0.33.0

## 0.32.1

## 0.32.0

## 0.31.0

## 0.30.1

## 0.30.0

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.11.0

## 0.29.0

### Patch Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rewrite MinIO signed URL connect hosts via `dockerAwareFetch` so converter downloads and CDN uploads work from Docker while keeping SigV4 `Host` headers intact.

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Link converter jobs at enqueue (drop Job.payload JSONB scan), send only sanitized linked-job fields to the browser, guard web Retry against in-flight jobs, and harden dockerAwareFetch (signal/Request headers) while sharing it for signed URL downloads.

- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526)]:
  - @curvenote/common@0.10.0

## 0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [[`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/common@0.9.0

## 0.26.1

## 0.26.0

### Patch Changes

- Updated dependencies [[`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/common@0.8.0

## 0.25.0

## 0.24.3

## 0.24.2

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

## 0.24.1

### Patch Changes

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/common@0.7.0

## 0.24.0

## 0.23.0

## 0.22.2

## 0.22.1

## 0.22.0

## 0.21.0

## 0.20.2

## 0.20.1

### Patch Changes

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13)]:
  - @curvenote/common@0.6.1

## 0.20.0

### Patch Changes

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0

## 0.19.1

## 0.19.0

### Patch Changes

- Updated dependencies [[`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3)]:
  - @curvenote/common@0.5.1

## 0.18.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/common@0.5.0

## 0.17.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/common@0.4.3

## 0.17.0

## 0.16.3

## 0.16.2

## 0.16.1

## 0.16.0

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Titles for videos are optional

## 0.15.6

## 0.15.5

## 0.15.4

## 0.15.3

## 0.15.2

## 0.15.1

## 0.15.0

### Minor Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sugnififcant updgrade to support extension checks interfaces and new SCMS Work degigns

### Patch Changes

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72)]:
  - @curvenote/common@0.4.0
