# @curvenote/blocks

## 1.6.4

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `POST /v1/uploads/commit` caps its `files` array at `MAX_UPLOAD_COMMIT_FILES` (4096, exported from `@curvenote/common`): each entry costs a staged-object HEAD check and a copy into the CDN, so an uncapped array was an unbounded storage fan-out per request. `POST /v1/uploads/stage` gets the same bound (`MAX_UPLOAD_STAGE_FILES`, 4096): each entry costs a HEAD check and a presigned URL per miss. Over the cap either request is a 400 before any storage call. The CLI and the task converter commit a larger deploy in chunks (`chunkUploadCommitFiles`) and stage it in chunks too (`chunkUploadStageFiles`): `POST /v1/uploads/stage` takes an optional `cdnKey`, and the clients send back the key the first chunk minted, so the whole deploy still commits under one key.

## 1.6.3

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

## 1.6.2

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

## 1.6.1

### Patch Changes

- [#756](https://github.com/curvenote/curvenote/pull/756) [`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump `myst-*` deps

## 1.6.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

## 1.5.30

### Patch Changes

- [#734](https://github.com/curvenote/curvenote/pull/734) [`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume myst@1.6.3

## 1.5.29

### Patch Changes

- b430454: Bump myst versions

## 1.5.28

### Patch Changes

- 2a28d5d: Update myst and dependencies

## 1.5.27

### Patch Changes

- 2db91fd: Updates to myst v1.3.5

## 1.5.26

### Patch Changes

- 481e268: Bump `myst` to `v1.2.5` / `v1.4.4`
- 481e268: Bump myst dependencies (v1.2.4)

## 1.5.25

### Patch Changes

- 3780ccb: Expose `input2name` and add a default block part name

## 1.5.24

### Patch Changes

- b122528: Update to esm modules
- 9548cdf: Updates to myst 0.1.31

## 1.5.23

### Patch Changes

- 2090f1e: Update myst to 0.1.28

## 1.5.22

### Patch Changes

- 5ca33fd: Updates to myst

## 1.5.21

### Patch Changes

- 2646bf7: Upgrade to myst 0.1.19

## 1.5.20

### Patch Changes

- b2480fd: Upgrade to myst 0.1.17

## 1.5.19

### Patch Changes

- 5339cb0: Upgrade to mystjs 0.1.15

## 1.5.18

### Patch Changes

- 6041700: Bump dependency versions

## 1.5.17

### Patch Changes

- 2d4bfbf: Catch unicode accents in title creation
- b8a97ee: Add part to block export

## 1.5.16

### Patch Changes

- e3a2d05: Move site and project config to new myst-config package
- Updated dependencies [e3a2d05]
  - myst-config@0.0.2

## 1.5.15

### Patch Changes

- 7f11596: Deduplicate SiteConfig, SiteManifest types/validation

## 1.5.14

### Patch Changes

- 58adf87: Added consistent-type-imports eslint rule
- 9ae455e: Improve install of @cuvenote/blocks in the monorepo

## 1.5.13

### Patch Changes

- e29e889: Add blocks to monorepo, improve linting for development in other monorepos

## 1.5.9

### Patch Changes

- 0a1509c: Add information for inclusion in a subrepo
- 1b23694: Update typescript and @curvenote/blocks
