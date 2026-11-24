# curvenote

## 0.19.2

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - The CLI's links to the docs point at pages that exist: authentication at `/docs/cli/authentication` (it was `/docs/cli/authorization`) and `curvenote pull` at `/docs/cli/commands/pull`. The READMEs' authentication link is fixed too.

## 0.19.1

## 0.19.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `curvenote submit` and `curvenote works register` take `--submission-tags "Blog Post,Tutorial"` to set a submission's tags (site admins only), and `curvenote submission list` shows them and filters with `--submission-tag blog-post`. The API gains `PUT /sites/:site/submissions/:id/tags`, and submission listings return `submission_tags`. `--tags` still sets the version tags.

## 0.18.2

## 0.18.1

## 0.18.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The `curvenote` package depends only on what its bundled CLI loads at runtime, `jsdom` and `esbuild`. Everything else is bundled in, so installing it no longer pulls in about a thousand packages it never uses, and a missing package in that tree can no longer break the install.

  Its `jsdom` moves from 19 to 27, so the install has no deprecated packages left. jsdom 27 needs Node 20.19, 22.12 or 24, and the CLI now asks for the same: `^20.19.0 || ^22.12.0 || ^24.0.0`.

## 0.17.7

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.17.7

## 0.17.6

### Patch Changes

- Updated dependencies:
  - @curvenote/cli@0.17.6

## 0.17.5

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.17.4

## 0.17.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.17.3

## 0.17.2

### Patch Changes

- [#1058](https://github.com/curvenote/curvenote/pull/1058) [`b779bfb`](https://github.com/curvenote/curvenote/commit/b779bfbe80deab6933bd7748e5d0e4c800508b09) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Run `curvenote start` and `curvenote build` without token refresh so local preview and builds work offline and do not fail when a saved token cannot reach the API

- Updated dependencies []:
  - @curvenote/cli@0.17.2

## 0.17.1

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

- Updated dependencies [[`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181)]:
  - @curvenote/cli@0.17.1

## 0.17.0

### Minor Changes

- [#1049](https://github.com/curvenote/curvenote/pull/1049) [`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add plugin-defined site renderers, including dependency-aware TSX bundling, CDN URL rewriting, and safe lazy loading of esbuild.

### Patch Changes

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022)]:
  - @curvenote/cli@0.17.0

## 0.16.5

### Patch Changes

- Updated dependencies [[`5059a87`](https://github.com/curvenote/curvenote/commit/5059a87952831cfcdb37ef7fd14d65aa89f5cd95)]:
  - @curvenote/cli@0.16.5

## 0.16.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.16.4

## 0.16.3

### Patch Changes

- [#895](https://github.com/curvenote/curvenote/pull/895) [`02f2020`](https://github.com/curvenote/curvenote/commit/02f2020815c0a75ea01ab7bd07f631b44af95e18) Thanks [@dependabot](https://github.com/apps/dependabot)! - Update to latest `mystmd` - with figure > grid fix (`v1.9.1+`)

- Updated dependencies [[`02f2020`](https://github.com/curvenote/curvenote/commit/02f2020815c0a75ea01ab7bd07f631b44af95e18)]:
  - @curvenote/cli@0.16.3

## 0.16.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli@0.16.2

## 0.16.1

### Patch Changes

- [#901](https://github.com/curvenote/curvenote/pull/901) [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f) Thanks [@fwkoch](https://github.com/fwkoch)! - Allow explicit yaml path for work register

- [#893](https://github.com/curvenote/curvenote/pull/893) [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3) Thanks [@fwkoch](https://github.com/fwkoch)! - Add tags to work and submission version metadata

- [#901](https://github.com/curvenote/curvenote/pull/901) [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f) Thanks [@fwkoch](https://github.com/fwkoch)! - Expose work-metadata and submission-metadata on register

- Updated dependencies [[`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f), [`8a5c49d`](https://github.com/curvenote/curvenote/commit/8a5c49d73eb3409b6b4c6eb59aa03d29e4c43505), [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3), [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f)]:
  - @curvenote/cli@0.16.1

## 0.16.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/cli@0.16.0

## 0.15.2

### Patch Changes

- [#881](https://github.com/curvenote/curvenote/pull/881) [`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump myst to v1.9.0

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/cli@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [[`14d52df`](https://github.com/curvenote/curvenote/commit/14d52dfcf8cc6257af65c7d029cf7bd88c1b8599)]:
  - @curvenote/cli@0.15.1

## 0.15.0

### Patch Changes

- [#844](https://github.com/curvenote/curvenote/pull/844) [`0f0a11a`](https://github.com/curvenote/curvenote/commit/0f0a11a35e0d54e1eee3052021d30d8833572775) Thanks [@rowanc1](https://github.com/rowanc1)! - Remove the duplicate hero directive

- [#846](https://github.com/curvenote/curvenote/pull/846) [`3d25d74`](https://github.com/curvenote/curvenote/commit/3d25d7435bc0898c19a17c5535995b88ee570040) Thanks [@rowanc1](https://github.com/rowanc1)! - Execute option for submit

- Updated dependencies [[`0f0a11a`](https://github.com/curvenote/curvenote/commit/0f0a11a35e0d54e1eee3052021d30d8833572775), [`b2d32b4`](https://github.com/curvenote/curvenote/commit/b2d32b429fec3433c515de8a2f75da1f51673d05), [`3d25d74`](https://github.com/curvenote/curvenote/commit/3d25d7435bc0898c19a17c5535995b88ee570040)]:
  - @curvenote/cli@0.15.0

## 0.14.3

### Patch Changes

- [#771](https://github.com/curvenote/curvenote/pull/771) [`6ede6b9`](https://github.com/curvenote/curvenote/commit/6ede6b9ceb069c1a7fb803916cfcadbeeb31e780) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Changed default configuration to use `scms` subdomain

- Updated dependencies [[`6ede6b9`](https://github.com/curvenote/curvenote/commit/6ede6b9ceb069c1a7fb803916cfcadbeeb31e780)]:
  - @curvenote/cli@0.14.3

## 0.14.2

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

- Updated dependencies [[`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c)]:
  - @curvenote/cli@0.14.2

## 0.14.1

### Patch Changes

- Updated dependencies [[`ff63a73`](https://github.com/curvenote/curvenote/commit/ff63a73efa5933ffdff8318f79fa1453596c1f7c)]:
  - @curvenote/cli@0.14.1

## 0.14.0

### Patch Changes

- Updated dependencies [[`725d1ec`](https://github.com/curvenote/curvenote/commit/725d1ec7567e80f14c7e06e36e96452de0ce394f), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72)]:
  - @curvenote/cli@0.14.0

## 0.13.5

### Patch Changes

- [#789](https://github.com/curvenote/curvenote/pull/789) [`3a7ed2c`](https://github.com/curvenote/curvenote/commit/3a7ed2c8bf573895c8de17c317f93a886440ad0c) Thanks [@github-actions](https://github.com/apps/github-actions)! - Force a package bump due to broken release tarball for v0.13.4

- Updated dependencies [[`3a7ed2c`](https://github.com/curvenote/curvenote/commit/3a7ed2c8bf573895c8de17c317f93a886440ad0c)]:
  - @curvenote/cli@0.13.5

## 0.13.4

### Patch Changes

- [#785](https://github.com/curvenote/curvenote/pull/785) [`2fa2dab`](https://github.com/curvenote/curvenote/commit/2fa2dab41b274c78b99382c7597bdb8c773a5887) Thanks [@rowanc1](https://github.com/rowanc1)! - Changed default configuration to use `scms` subdomain

- Updated dependencies [[`2fa2dab`](https://github.com/curvenote/curvenote/commit/2fa2dab41b274c78b99382c7597bdb8c773a5887)]:
  - @curvenote/cli@0.13.4

## 0.13.3

### Patch Changes

- [#774](https://github.com/curvenote/curvenote/pull/774) [`edfb7b8`](https://github.com/curvenote/curvenote/commit/edfb7b89991730128221ad150b9a3313687558c2) Thanks [@github-actions](https://github.com/apps/github-actions)! - Changed default configuration to use `scms` subdomain

- Updated dependencies [[`edfb7b8`](https://github.com/curvenote/curvenote/commit/edfb7b89991730128221ad150b9a3313687558c2)]:
  - @curvenote/cli@0.13.3

## 0.13.2

### Patch Changes

- [#765](https://github.com/curvenote/curvenote/pull/765) [`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Do not extend or expand `curvenote.yml#project` when initializing from github

- [#765](https://github.com/curvenote/curvenote/pull/765) [`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Using v7 uuids for key generation during template based init, with API validation and retries

- Updated dependencies [[`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934), [`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934)]:
  - @curvenote/cli@0.13.2

## 0.13.1

### Patch Changes

- Updated dependencies [[`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004)]:
  - @curvenote/cli@0.13.1

## 0.13.0

### Patch Changes

- Updated dependencies [[`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd)]:
  - @curvenote/cli@0.13.0

## 0.12.27

## 0.12.26

### Patch Changes

- [#739](https://github.com/curvenote/curvenote/pull/739) [`b2e6b1c`](https://github.com/curvenote/curvenote/commit/b2e6b1c2da5532f3c13834e359703f147dcd224d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adds a `--skip-build` option to `curvenote submit` to avoid the clean and rebuild step.

## 0.12.25

## 0.12.24

## 0.12.23

## 0.12.22

## 0.12.21

### Patch Changes

- [`c0b68a8`](https://github.com/curvenote/curvenote/commit/c0b68a813bf8d907505ee177bf4ed4616732fbf9) Thanks [@rowanc1](https://github.com/rowanc1)! - Releasing fixed readme links

## 0.12.20

### Patch Changes

- 3775d1c: Add env variables for myst whitelabeling

## 0.12.19

### Patch Changes

- 4268bce: Upgrade to mystmd 1.5.1

## 0.12.18

### Patch Changes

- 11c5933: Expose existing push options to CLI

## 0.12.17

### Patch Changes

- 83bd0c1: Allow works to be pushed to public CDN

## 0.12.16

### Patch Changes

- 6ceb5c8: Add work push to cli
- 6ceb5c8: Add site init set landing content to cli

## 0.12.15

### Patch Changes

- 2371d0c: MyST 1.3.28

## 0.12.14

## 0.12.13

## 0.12.12

### Patch Changes

- 9a02f82: Update to myst 1.3.26

## 0.12.11

## 0.12.10

## 0.12.9

### Patch Changes

- e811146: Update to mystmd 1.3.25
- 173f815: Upgrade to MyST 1.3.24

## 0.12.8

## 0.12.7

## 0.12.6

## 0.12.5

## 0.12.4

## 0.12.3

## 0.12.2

## 0.12.1

## 0.12.0

### Minor Changes

- fc08539: Overhaul of token management and sessions so that `token.aud` is honored for session token creation and `token.cfg` is used for configuration when present.

## 0.11.2

### Patch Changes

- f156729: Update to myst-cli 1.3.20

## 0.11.1

## 0.11.0

### Minor Changes

- 27d2fee: Add `cn` as an additional cli entrypoint

## 0.10.2

### Patch Changes

- 20d9914: Exit when task completes from CLI and cancel other promises
- 20d9914: Update packages

## 0.10.1

### Patch Changes

- b6fb911: bump myst

## 0.10.0

### Patch Changes

- b653945: Update to MyST 1.3.10

## 0.9.20

### Patch Changes

- 6f5cdd3: Bump MyST to v1.3.7

## 0.9.19

## 0.9.18

## 0.9.17

## 0.9.16

### Patch Changes

- 26276ff: Log waiting on long fetches
- c42d8c2: Update to myst v1.3.3

## 0.9.15

## 0.9.14

## 0.9.13

## 0.9.12

## 0.9.11

## 0.9.10

## 0.9.9

## 0.9.8

## 0.9.7

## 0.9.6

## 0.9.5

## 0.9.4

## 0.9.3

### Patch Changes

- cdca330: Upgrade Toc case to match MyST

## 0.9.2

### Patch Changes

- 51566c7: Change webp max sizes

## 0.9.1

## 0.9.0

### Minor Changes

- ca0dcfb: Deprecate export cli, change build cli to match myst

### Patch Changes

- ca0dcfb: Consume shared CLI interfaces from myst
- ca0dcfb: Remove multi-export functions
- ca0dcfb: Add --all option to token delete
- ca0dcfb: Move auth cli command under token

## 0.8.58

## 0.8.57

### Patch Changes

- f0eb01b: Add execute flag to deploy
- bbbdc17: Allow collection/kind options on check

## 0.8.56

## 0.8.55

## 0.8.54

## 0.8.53

### Patch Changes

- e86db56: Allow user to set curvenote to anonymous session

## 0.8.52

## 0.8.51

## 0.8.50

### Patch Changes

- cd48c20: Update submission to use key not transfer.yml

## 0.8.49

### Patch Changes

- abefe08: Added support for collections

## 0.8.48

### Patch Changes

- f349c3a: Enable key based [un]publishing
- 762d603: Update submission CLI for publish/unpublish

## 0.8.47

### Patch Changes

- 08be003: Add maxSize webp option to cli and default to larger value for deploy/submit

## 0.8.46

## 0.8.45

### Patch Changes

- ba71206: Bump `mystmd`

## 0.8.44

### Patch Changes

- 457f4b7: Some cli commands should skip project loading
- 47a1009: `curvenote submit` now uses the sites API for uploads, draft submissions by default go to temporary cdn, uploads will re-try 3 times, and can optionally also try to resume

## 0.8.43

### Patch Changes

- 640dd94: Add typst and cache to clean options
- 640dd94: Fix site build cli command to correct scope
- 640dd94: Add jats and meca to export/clean cli
- 640dd94: Add typst export to curvenote cli

## 0.8.42

### Patch Changes

- b18c8a3: 🔑 key based submissions, auto detect git repo and read source data
- c9c84da: Update to myst v1.1.43

## 0.8.41

### Patch Changes

- cdc6d17: Add jsdom to the dependencies

## 0.8.40

### Patch Changes

- 4ca9d5d: All submissions now create a build report. Logging same information during new, draft and updated submissions.
- 47bbf26: Simplify packaging of curvenote for faster install times
