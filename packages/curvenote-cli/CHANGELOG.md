# curvenote

## 0.19.2

### Patch Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - The CLI's links to the docs point at pages that exist: authentication at `/docs/cli/authentication` (it was `/docs/cli/authorization`) and `curvenote pull` at `/docs/cli/commands/pull`. The READMEs' authentication link is fixed too.

- Updated dependencies:
  - @curvenote/common@0.13.1
  - @curvenote/cli-plugin@0.19.2
  - @curvenote/check-definitions@0.19.2
  - @curvenote/check-implementations@0.19.2

## 0.19.1

### Patch Changes

- Updated dependencies:
  - @curvenote/common@0.13.0
  - @curvenote/ext-template@0.9.2
  - @curvenote/cli-plugin@0.19.1
  - @curvenote/check-definitions@0.19.1
  - @curvenote/check-implementations@0.19.1

## 0.19.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `curvenote submit` and `curvenote works register` take `--submission-tags "Blog Post,Tutorial"` to set a submission's tags (site admins only), and `curvenote submission list` shows them and filters with `--submission-tag blog-post`. The API gains `PUT /sites/:site/submissions/:id/tags`, and submission listings return `submission_tags`. `--tags` still sets the version tags.

### Patch Changes

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Drop the unused `@google-cloud/storage` dependency, which pulled node-forge in through google-p12-pem.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `curvenote submission list --venue <site>` asks the server for that venue's submissions only, instead of downloading all of your submissions and filtering them in the CLI.

- Updated dependencies:
  - @curvenote/check-definitions@0.19.0
  - @curvenote/check-implementations@0.19.0
  - @curvenote/common@0.12.0
  - @curvenote/ext-template@0.9.1
  - @curvenote/cli-plugin@0.19.0

## 0.18.2

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `curvenote submission list` prints the submission's kind name instead of `[object Object]`, and its active version's status, in a row now called `Active Version Status`, instead of `undefined`. The published rows read the published version and the submission's publication date, so a published submission shows `Published? Yes` again. The published version's date row is called `Published Version Submitted`, since it shows when that version was submitted, not when it was published. A date-only publication date prints as that day, with no time, in any time zone.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/common` exports `UNFINISHED_VERSION_STATUSES` (DRAFT and INCOMPLETE) and `isUnfinishedVersionStatus`, and `@curvenote/scms-core` re-exports both. `curvenote submit` skips INCOMPLETE submissions like DRAFT ones when choosing one to update, since CLI previews (`--draft`) are now saved as INCOMPLETE.

- Updated dependencies:
  - @curvenote/common@0.11.1
  - @curvenote/cli-plugin@0.18.2
  - @curvenote/check-definitions@0.18.2
  - @curvenote/check-implementations@0.18.2

## 0.18.1

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The `card:blog` and `person` directives come from `@curvenote/cli-plugin`, next to `hero` and `footer`, and `@curvenote/cli` no longer depends on `@curvenote/ext-blog` or `@curvenote/ext-person`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `curvenote check` keeps a check optional when the site's kind sets it to warn. A failing result can still make a required check optional (an `error_rules` ignore), but can no longer make an optional one required, so a dead link under a kind that warns on Links Resolve no longer fails the check.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The `footer` directive comes from `@curvenote/cli-plugin`, next to `hero`, and `@curvenote/cli` no longer depends on `@curvenote/ext-footer`.

- Updated dependencies:
  - @curvenote/cli-plugin@0.18.1
  - @curvenote/check-implementations@0.18.1
  - @curvenote/check-definitions@0.18.1

## 0.18.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli-plugin@0.18.0
  - @curvenote/check-definitions@0.18.0
  - @curvenote/check-implementations@0.18.0
  - @curvenote/ext-blog@2.2.1
  - @curvenote/ext-person@2.2.1

## 0.17.7

### Patch Changes

- Updated dependencies:
  - @curvenote/ext-footer@0.9.0
  - @curvenote/ext-template@0.9.0
  - @curvenote/cli-plugin@0.17.7
  - @curvenote/check-definitions@0.17.7
  - @curvenote/check-implementations@0.17.7
  - @curvenote/ext-blog@2.2.0
  - @curvenote/ext-person@2.2.0

## 0.17.6

### Patch Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - Depend on `@curvenote/ext-blog` and `@curvenote/ext-person` 2.x, which share `@curvenote/common` with the CLI instead of pulling in older copies and an extra React

- Updated dependencies:
  - @curvenote/common@0.11.0
  - @curvenote/ext-blog@2.0.2
  - @curvenote/ext-person@2.0.2
  - @curvenote/cli-plugin@0.17.6
  - @curvenote/check-definitions@0.17.6
  - @curvenote/check-implementations@0.17.6

## 0.17.5

### Patch Changes

- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526)]:
  - @curvenote/common@0.10.0
  - @curvenote/cli-plugin@0.17.5
  - @curvenote/check-definitions@0.17.5
  - @curvenote/check-implementations@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies [[`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/common@0.9.0
  - @curvenote/cli-plugin@0.17.4
  - @curvenote/check-definitions@0.17.4
  - @curvenote/check-implementations@0.17.4

## 0.17.3

### Patch Changes

- Updated dependencies [[`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/common@0.8.0
  - @curvenote/cli-plugin@0.17.3
  - @curvenote/check-definitions@0.17.3
  - @curvenote/check-implementations@0.17.3

## 0.17.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/cli-plugin@0.17.2
  - @curvenote/check-definitions@0.17.2
  - @curvenote/check-implementations@0.17.2

## 0.17.1

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

- Updated dependencies []:
  - @curvenote/cli-plugin@0.17.1
  - @curvenote/check-definitions@0.17.1
  - @curvenote/check-implementations@0.17.1

## 0.17.0

### Minor Changes

- [#1049](https://github.com/curvenote/curvenote/pull/1049) [`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add plugin-defined site renderers, including dependency-aware TSX bundling, CDN URL rewriting, and safe lazy loading of esbuild.

### Patch Changes

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/common@0.7.0
  - @curvenote/cli-plugin@0.17.0
  - @curvenote/check-definitions@0.17.0
  - @curvenote/check-implementations@0.17.0

## 0.16.5

### Patch Changes

- [#966](https://github.com/curvenote/curvenote/pull/966) [`5059a87`](https://github.com/curvenote/curvenote/commit/5059a87952831cfcdb37ef7fd14d65aa89f5cd95) Thanks [@fwkoch](https://github.com/fwkoch)! - Relax overaggressive DOI coercion

- Updated dependencies []:
  - @curvenote/cli-plugin@0.16.5
  - @curvenote/check-definitions@0.16.5
  - @curvenote/check-implementations@0.16.5

## 0.16.4

### Patch Changes

- Updated dependencies [[`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03), [`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03)]:
  - @curvenote/check-implementations@0.16.4
  - @curvenote/check-definitions@0.16.4
  - @curvenote/cli-plugin@0.16.4

## 0.16.3

### Patch Changes

- [#895](https://github.com/curvenote/curvenote/pull/895) [`02f2020`](https://github.com/curvenote/curvenote/commit/02f2020815c0a75ea01ab7bd07f631b44af95e18) Thanks [@dependabot](https://github.com/apps/dependabot)! - Update to latest `mystmd` - with figure > grid fix (`v1.9.1+`)

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13)]:
  - @curvenote/common@0.6.1
  - @curvenote/cli-plugin@0.16.3
  - @curvenote/check-definitions@0.16.3
  - @curvenote/check-implementations@0.16.3

## 0.16.2

### Patch Changes

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0
  - @curvenote/cli-plugin@0.16.2
  - @curvenote/check-definitions@0.16.2
  - @curvenote/check-implementations@0.16.2

## 0.16.1

### Patch Changes

- [#901](https://github.com/curvenote/curvenote/pull/901) [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f) Thanks [@fwkoch](https://github.com/fwkoch)! - Allow explicit yaml path for work register

- [#905](https://github.com/curvenote/curvenote/pull/905) [`8a5c49d`](https://github.com/curvenote/curvenote/commit/8a5c49d73eb3409b6b4c6eb59aa03d29e4c43505) Thanks [@fwkoch](https://github.com/fwkoch)! - Prevent draft -> submission conversions

- [#893](https://github.com/curvenote/curvenote/pull/893) [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3) Thanks [@fwkoch](https://github.com/fwkoch)! - Add tags to work and submission version metadata

- [#901](https://github.com/curvenote/curvenote/pull/901) [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f) Thanks [@fwkoch](https://github.com/fwkoch)! - Expose work-metadata and submission-metadata on register

- Updated dependencies [[`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3)]:
  - @curvenote/common@0.5.1
  - @curvenote/cli-plugin@0.16.1
  - @curvenote/check-definitions@0.16.1
  - @curvenote/check-implementations@0.16.1

## 0.16.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#891](https://github.com/curvenote/curvenote/pull/891) [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed code supporting legacy API, surfacing fatal errors that were previously swallowed

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/cli-plugin@0.16.0
  - @curvenote/check-definitions@0.16.0
  - @curvenote/check-implementations@0.16.0
  - @curvenote/blocks@1.6.3
  - @curvenote/common@0.5.0

## 0.15.2

### Patch Changes

- [#881](https://github.com/curvenote/curvenote/pull/881) [`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump myst to v1.9.0

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/check-implementations@0.15.2
  - @curvenote/cli-plugin@0.15.2
  - @curvenote/check-definitions@0.15.2
  - @curvenote/common@0.4.3

## 0.15.1

### Patch Changes

- [`14d52df`](https://github.com/curvenote/curvenote/commit/14d52dfcf8cc6257af65c7d029cf7bd88c1b8599) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix fatal crash during checks when a `card` directive has no url field, when url is missing the card is no longer treated as a link.

- Updated dependencies []:
  - @curvenote/cli-plugin@0.15.1
  - @curvenote/check-definitions@0.15.1
  - @curvenote/check-implementations@0.15.1

## 0.15.0

### Minor Changes

- [#865](https://github.com/curvenote/curvenote/pull/865) [`b2d32b4`](https://github.com/curvenote/curvenote/commit/b2d32b429fec3433c515de8a2f75da1f51673d05) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add websocket logger

### Patch Changes

- [#844](https://github.com/curvenote/curvenote/pull/844) [`0f0a11a`](https://github.com/curvenote/curvenote/commit/0f0a11a35e0d54e1eee3052021d30d8833572775) Thanks [@rowanc1](https://github.com/rowanc1)! - Remove the duplicate hero directive

- [#846](https://github.com/curvenote/curvenote/pull/846) [`3d25d74`](https://github.com/curvenote/curvenote/commit/3d25d7435bc0898c19a17c5535995b88ee570040) Thanks [@rowanc1](https://github.com/rowanc1)! - Execute option for submit

- Updated dependencies []:
  - @curvenote/cli-plugin@0.15.0

## 0.14.3

### Patch Changes

- [#771](https://github.com/curvenote/curvenote/pull/771) [`6ede6b9`](https://github.com/curvenote/curvenote/commit/6ede6b9ceb069c1a7fb803916cfcadbeeb31e780) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Changed default configuration to use `scms` subdomain

- Updated dependencies []:
  - @curvenote/cli-plugin@0.14.3

## 0.14.2

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

- Updated dependencies [[`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c)]:
  - @curvenote/check-implementations@0.1.2
  - @curvenote/check-definitions@0.1.2
  - @curvenote/cli-plugin@0.14.2
  - @curvenote/blocks@1.6.2
  - @curvenote/common@0.4.1

## 0.14.1

### Patch Changes

- [#804](https://github.com/curvenote/curvenote/pull/804) [`ff63a73`](https://github.com/curvenote/curvenote/commit/ff63a73efa5933ffdff8318f79fa1453596c1f7c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding bluesky link decorator

- Updated dependencies []:
  - @curvenote/cli-plugin@0.14.1

## 0.14.0

### Minor Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sugnififcant updgrade to support extension checks interfaces and new SCMS Work degigns

### Patch Changes

- [#805](https://github.com/curvenote/curvenote/pull/805) [`725d1ec`](https://github.com/curvenote/curvenote/commit/725d1ec7567e80f14c7e06e36e96452de0ce394f) Thanks [@fwkoch](https://github.com/fwkoch)! - Add manual redirect handling to session fetch to persist headers

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72)]:
  - @curvenote/common@0.4.0
  - @curvenote/cli-plugin@0.14.0

## 0.13.5

### Patch Changes

- [#789](https://github.com/curvenote/curvenote/pull/789) [`3a7ed2c`](https://github.com/curvenote/curvenote/commit/3a7ed2c8bf573895c8de17c317f93a886440ad0c) Thanks [@github-actions](https://github.com/apps/github-actions)! - Force a package bump due to broken release tarball for v0.13.4

- Updated dependencies []:
  - @curvenote/cli-plugin@0.13.5

## 0.13.4

### Patch Changes

- [#785](https://github.com/curvenote/curvenote/pull/785) [`2fa2dab`](https://github.com/curvenote/curvenote/commit/2fa2dab41b274c78b99382c7597bdb8c773a5887) Thanks [@rowanc1](https://github.com/rowanc1)! - Changed default configuration to use `scms` subdomain

- Updated dependencies []:
  - @curvenote/cli-plugin@0.13.4

## 0.13.3

### Patch Changes

- [#774](https://github.com/curvenote/curvenote/pull/774) [`edfb7b8`](https://github.com/curvenote/curvenote/commit/edfb7b89991730128221ad150b9a3313687558c2) Thanks [@github-actions](https://github.com/apps/github-actions)! - Changed default configuration to use `scms` subdomain

- Updated dependencies []:
  - @curvenote/cli-plugin@0.13.3

## 0.13.2

### Patch Changes

- [#765](https://github.com/curvenote/curvenote/pull/765) [`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Do not extend or expand `curvenote.yml#project` when initializing from github

- [#765](https://github.com/curvenote/curvenote/pull/765) [`a59cfe2`](https://github.com/curvenote/curvenote/commit/a59cfe2a7387c8b3c89f6355cbf54b388a75c934) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Using v7 uuids for key generation during template based init, with API validation and retries

- Updated dependencies []:
  - @curvenote/cli-plugin@0.13.2

## 0.13.1

### Patch Changes

- [#756](https://github.com/curvenote/curvenote/pull/756) [`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump `myst-*` deps

- Updated dependencies [[`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004), [`65cb539`](https://github.com/curvenote/curvenote/commit/65cb53950fe9f1a1f6b24d31a2a75f0822d0578c), [`e559c93`](https://github.com/curvenote/curvenote/commit/e559c932deaf2cf19e800e40504fca6a955e2acf)]:
  - @curvenote/check-implementations@0.1.1
  - @curvenote/check-definitions@0.1.1
  - @curvenote/cli-plugin@0.13.1
  - @curvenote/blocks@1.6.1
  - @curvenote/common@0.3.3

## 0.13.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

### Patch Changes

- Updated dependencies [[`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd)]:
  - @curvenote/check-implementations@0.1.0
  - @curvenote/check-definitions@0.1.0
  - @curvenote/cli-plugin@0.13.0
  - @curvenote/blocks@1.6.0
  - @curvenote/common@0.3.0

## 0.12.27

### Patch Changes

- Updated dependencies [[`377ee3a`](https://github.com/curvenote/curvenote/commit/377ee3a077f0fc6e848a830792720a739ad186bc)]:
  - @curvenote/cli-plugin@0.12.27
  - @curvenote/common@0.2.24

## 0.12.26

### Patch Changes

- [#739](https://github.com/curvenote/curvenote/pull/739) [`b2e6b1c`](https://github.com/curvenote/curvenote/commit/b2e6b1c2da5532f3c13834e359703f147dcd224d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adds a `--skip-build` option to `curvenote submit` to avoid the clean and rebuild step.

- Updated dependencies []:
  - @curvenote/cli-plugin@0.12.26

## 0.12.25

### Patch Changes

- [#740](https://github.com/curvenote/curvenote/pull/740) [`b632f4f`](https://github.com/curvenote/curvenote/commit/b632f4f091e464e6e9286bebf6206cdc55fb2214) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bumping `mystmd` to `v1.6.6`

- Updated dependencies []:
  - @curvenote/cli-plugin@0.12.25

## 0.12.24

### Patch Changes

- Updated dependencies [[`4835771`](https://github.com/curvenote/curvenote/commit/4835771d28b0875d5309ec4450142dfdde8578ee)]:
  - @curvenote/cli-plugin@0.12.24

## 0.12.23

### Patch Changes

- [#734](https://github.com/curvenote/curvenote/pull/734) [`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume myst@1.6.3

- Updated dependencies [[`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c)]:
  - @curvenote/check-implementations@0.0.29
  - @curvenote/check-definitions@0.0.29
  - @curvenote/cli-plugin@0.12.23
  - @curvenote/blocks@1.5.30
  - @curvenote/common@0.2.23

## 0.12.22

### Patch Changes

- [#732](https://github.com/curvenote/curvenote/pull/732) [`0027ec6`](https://github.com/curvenote/curvenote/commit/0027ec6dc5267a9bdb7d5b896b29c34b21986f21) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Inserted a new question when nested project folders are found on `cn init`

- [#732](https://github.com/curvenote/curvenote/pull/732) [`0027ec6`](https://github.com/curvenote/curvenote/commit/0027ec6dc5267a9bdb7d5b896b29c34b21986f21) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extended `curvenote init` with template support and new initialization options:
  - `cn init --github <url>` - Initialize from GitHub repository with interactive questions
  - `cn init --curvenote <url>` - Initialize from Curvenote project URL
  - `cn init --write-template` - Generate customizable `template.yml` file
  - `cn init --improve` - Update existing project by re-answering template questions
  - `cn init --add-authors <orcid|github>` - Add authors via ORCID or GitHub username lookup
  - `--output <folder>` option for all init commands
  - Template system with `people`, `text`, and `list` question types
  - Compact author YAML output (removes internal `id` and `nameParsed` fields)
  - GitHub profile scraping for comprehensive author metadata (ORCID, social links, affiliations)

- Updated dependencies [[`87b129a`](https://github.com/curvenote/curvenote/commit/87b129a9af0f6c26aa8a31a680ede5fc66ae8329)]:
  - @curvenote/common@0.2.22
  - @curvenote/cli-plugin@0.12.22

## 0.12.21

### Patch Changes

- [#726](https://github.com/curvenote/curvenote/pull/726) [`76425d4`](https://github.com/curvenote/curvenote/commit/76425d43c2ada89222ea832d2ce571cfe6b0b5d0) Thanks [@rowanc1](https://github.com/rowanc1)! - Change from twitter to bluesky for social updates

- [#728](https://github.com/curvenote/curvenote/pull/728) [`0a1025e`](https://github.com/curvenote/curvenote/commit/0a1025e1412f8e850ca2e4ba8d4ebf056cbb45f3) Thanks [@rowanc1](https://github.com/rowanc1)! - Plugins are loaded by default.

- Updated dependencies [[`316cffe`](https://github.com/curvenote/curvenote/commit/316cffecc765e5f1d3abedb9ee0c789c703e3998), [`a651c71`](https://github.com/curvenote/curvenote/commit/a651c71255b95218d416269540062213cea2da78)]:
  - @curvenote/cli-plugin@0.12.21
  - @curvenote/common@0.2.21

## 0.12.20

### Patch Changes

- 3775d1c: Enable template download with no token
  - @curvenote/cli-plugin@0.12.20

## 0.12.19

### Patch Changes

- 4268bce: Upgrade to mystmd 1.5.1
  - @curvenote/cli-plugin@0.12.19

## 0.12.18

### Patch Changes

- @curvenote/cli-plugin@0.12.18

## 0.12.17

### Patch Changes

- 83bd0c1: Allow works to be pushed to public CDN
  - @curvenote/cli-plugin@0.12.17

## 0.12.16

### Patch Changes

- 6ceb5c8: Add work push to cli
- 606b39b: Write source zip to cdn when pushing work
- 6ceb5c8: Remove content from SiteDTO
- 6ceb5c8: Consume myst updates to plugin loading
- 6ceb5c8: Add site init set landing content to cli
- Updated dependencies [6ceb5c8]
  - @curvenote/common@0.2.20
  - @curvenote/cli-plugin@0.12.16

## 0.12.15

### Patch Changes

- @curvenote/cli-plugin@0.12.15
- @curvenote/common@0.2.19

## 0.12.14

### Patch Changes

- b0f9eaf: Bump myst package versions
- Updated dependencies [b0f9eaf]
  - @curvenote/check-implementations@0.0.28
  - @curvenote/check-definitions@0.0.28
  - @curvenote/cli-plugin@0.12.14
  - @curvenote/common@0.2.18

## 0.12.13

### Patch Changes

- e546d88: Enable anonymous api get requests
- Updated dependencies [0c62f02]
  - @curvenote/check-implementations@0.0.27
  - @curvenote/cli-plugin@0.12.13
  - @curvenote/check-definitions@0.0.27

## 0.12.12

### Patch Changes

- 9a02f82: Update to myst 1.3.26
  - @curvenote/cli-plugin@0.12.12

## 0.12.11

### Patch Changes

- 8872bee: Bumping to latest (bleeding edge) mystmd to fix fatal error in checkLinkTransform when processing card nodes with no url.
  - @curvenote/cli-plugin@0.12.11

## 0.12.10

### Patch Changes

- 48f5440: Allow date to be set on publish
- 48f5440: Look at site and my APIs for my submissions
  - @curvenote/cli-plugin@0.12.10

## 0.12.9

### Patch Changes

- e811146: Update to mystmd 1.3.25
- 1fe36ce: Extended the default configuration to include a `deploymentCdnUrl`, distinct from `publicCdnUrl`, where the former is used to `deploy` rather than `submit`.
- c81351a: Remove hard coded tmp-cdn url and unused (deprecated) upload functions
- Updated dependencies [0b44678]
  - @curvenote/common@0.2.15
  - @curvenote/cli-plugin@0.12.9

## 0.12.8

### Patch Changes

- 8f6dc56: Modifying session creation flow to allow valid session tokens to be used, not just user tokens.
  - @curvenote/cli-plugin@0.12.8

## 0.12.7

### Patch Changes

- Updated dependencies [2524232]
  - @curvenote/cli-plugin@0.12.7

## 0.12.6

### Patch Changes

- Updated dependencies [ef0537a]
  - @curvenote/cli-plugin@0.12.6
  - @curvenote/common@0.2.14

## 0.12.5

### Patch Changes

- 76b23b1: Fixes invalid URL when fetching templates for pdf builds
  - @curvenote/cli-plugin@0.12.5

## 0.12.4

### Patch Changes

- 196a006: Improved cli message when submission fails and added additional initial check on token validity when configured via the environment.
  - @curvenote/cli-plugin@0.12.4

## 0.12.3

### Patch Changes

- 6cc7238: Bump myst@1.3.22
  - @curvenote/cli-plugin@0.12.3

## 0.12.2

### Patch Changes

- 69c8fdf: Add missing slash to /my/ url
  - @curvenote/cli-plugin@0.12.2

## 0.12.1

### Patch Changes

- b007033: Improve output from `cn token check` to reflect status based on local verification and API response. Now reports on expired tokens nicely.
  - @curvenote/cli-plugin@0.12.1

## 0.12.0

### Minor Changes

- fc08539: Overhaul of token management and sessions so that `token.aud` is honored for session token creation and `token.cfg` is used for configuration when present.

### Patch Changes

- 228aff9: UX improvements on CLI for active expired tokens and on failure.
- 8ef9ac3: Additional debug logging
- Updated dependencies [fdb85f8]
- Updated dependencies [8ef9ac3]
  - @curvenote/common@0.2.11
  - @curvenote/cli-plugin@0.12.0

## 0.11.2

### Patch Changes

- f156729: Update to myst-cli 1.3.20
  - @curvenote/cli-plugin@0.11.2

## 0.11.1

### Patch Changes

- b430454: Bump myst versions
- Updated dependencies [b430454]
  - @curvenote/check-implementations@0.0.26
  - @curvenote/check-definitions@0.0.26
  - @curvenote/cli-plugin@0.11.1
  - @curvenote/blocks@1.5.29
  - @curvenote/common@0.2.10

## 0.11.0

### Patch Changes

- 2a28d5d: Update myst and dependencies
- Updated dependencies [2a28d5d]
  - @curvenote/check-implementations@0.0.25
  - @curvenote/check-definitions@0.0.25
  - @curvenote/cli-plugin@0.11.0
  - @curvenote/blocks@1.5.28
  - @curvenote/common@0.2.9

## 0.10.2

### Patch Changes

- 9a46ab2: Add footer/icon and landing plugins
- 20d9914: Update packages
- Updated dependencies [20d9914]
  - @curvenote/check-implementations@0.0.24
  - @curvenote/check-definitions@0.0.24
  - @curvenote/cli-plugin@0.10.2
  - @curvenote/common@0.2.8

## 0.10.1

### Patch Changes

- b6fb911: bump myst
  - @curvenote/cli-plugin@0.10.1

## 0.10.0

### Minor Changes

- fcfdb07: Exposed `performCleanRebuild` for apps using ts client

### Patch Changes

- @curvenote/cli-plugin@0.10.0

## 0.9.20

### Patch Changes

- 99529b9: Update to 1.3.8 and add blog cards
- 6f5cdd3: Bump MyST to v1.3.7
  - @curvenote/cli-plugin@0.9.20

## 0.9.19

### Patch Changes

- 143e9d6: Add person and template extensions
- 9a17382: Update to the latest check code
  - @curvenote/cli-plugin@0.9.19

## 0.9.18

### Patch Changes

- 2db91fd: Updates to myst v1.3.5
- Updated dependencies [2db91fd]
  - @curvenote/blocks@1.5.27
  - @curvenote/cli-plugin@0.9.18

## 0.9.17

### Patch Changes

- c3b3122: Bump myst to 1.3.4
  - @curvenote/cli-plugin@0.9.17

## 0.9.16

### Patch Changes

- 14c936b: Bump myst version to 1.3.2
- 26276ff: Log waiting on long fetches
  - @curvenote/cli-plugin@0.9.16

## 0.9.15

### Patch Changes

- 4c19212: Allow drafts to use works without key
  - @curvenote/cli-plugin@0.9.15

## 0.9.14

### Patch Changes

- 262b56c: Upgrade to v1.3.0
- 3ceb9ba: Add submission query param to work
  - @curvenote/cli-plugin@0.9.14

## 0.9.13

### Patch Changes

- e5bfac1: Consume myst 1.2.9
  - @curvenote/cli-plugin@0.9.13

## 0.9.12

### Patch Changes

- 1e70faa: Upload staging hotfix
  - @curvenote/cli-plugin@0.9.12

## 0.9.11

### Patch Changes

- 0dfe150: Using list based upload staging API
- 0dfe150: Bump mystjs to v1.2.8+
- 1dca7ae: Added debug logs for upload staging
  - @curvenote/cli-plugin@0.9.11

## 0.9.10

### Patch Changes

- dfe3114: Bump check versions
  - @curvenote/cli-plugin@0.9.10

## 0.9.9

### Patch Changes

- 6e3677a: Bump myst version
  - @curvenote/cli-plugin@0.9.9

## 0.9.8

### Patch Changes

- d9014c7: Update config/session loading to be async
  - @curvenote/cli-plugin@0.9.8

## 0.9.7

### Patch Changes

- a88376d: Update checks for gentler doi failures
  - @curvenote/cli-plugin@0.9.7

## 0.9.6

### Patch Changes

- 26125db: Bump @curvenote/check libs so link-check respects error-rules
  - @curvenote/cli-plugin@0.9.6

## 0.9.5

### Patch Changes

- 481e268: Bump `myst` to `v1.2.5` / `v1.4.4`
- 481e268: Bump myst dependencies (v1.2.4)
- Updated dependencies [481e268]
- Updated dependencies [f0009bc]
- Updated dependencies [9ae14f0]
- Updated dependencies [481e268]
  - @curvenote/cli-plugin@0.9.5
  - @curvenote/blocks@1.5.26

## 0.9.4

### Patch Changes

- 15e130e: Upgrade to myst v1.2.2
  - @curvenote/cli-plugin@0.9.4

## 0.9.3

### Patch Changes

- cdca330: Upgrade Toc case to match MyST
  - @curvenote/cli-plugin@0.9.3

## 0.9.2

### Patch Changes

- 90407ce: - Better error handling on unknown submission kind
  - More informative error message when the client cannot get a session token
- 51566c7: Change webp max sizes
- a71a06a: `curvenote deploy` uses new uploads mechanism
- 51566c7: Show upgrade notice
  - @curvenote/cli-plugin@0.9.2

## 0.9.1

### Patch Changes

- 47e4a6b: Just try to get venue collections without checking access
- 1193356: Move token removal suggestion to a more appropriate place
- fbdf7fc: Add circular dependency check
- f89308f: Update check command to only need kind, not collection
- a60d5c3: Split Curvenote plugin out to it's own package, enabling direct import into the doc site
- b5f22d1: CLI can consume `kind` as a string or object and is ready for deprecation of `kind_id`
- Updated dependencies [a60d5c3]
  - @curvenote/cli-plugin@0.9.1

## 0.9.0

### Minor Changes

- ca0dcfb: Deprecate export cli, change build cli to match myst

### Patch Changes

- 70eb5dd: Fixes bad required option on cn:articles and adds `show-count` option to both `cn:articles` and `cn:collections`
- ca0dcfb: Remove multi-export functions
- ca0dcfb: Reorganize old export commands as part of pull
- ca0dcfb: Add --all option to token delete
- ca0dcfb: Move auth cli command under token

## 0.8.58

### Patch Changes

- 669caa4: Move to new submission version api
- eb4d541: Better option naming on cn:articles directive

## 0.8.57

### Patch Changes

- 5d70bd5: Added a `thumbnails` option to the `cn:articles` directive.
- 4136c1a: Increased `work.key` upper limit
- 40ff9fe: Update myst to 1.1.55
- bbbdc17: Allow collection/kind options on check
- Updated dependencies [3780ccb]
  - @curvenote/blocks@1.5.25

## 0.8.56

### Patch Changes

- 83d9795: Retrun latest version

## 0.8.55

### Patch Changes

- bca9e4d: Bump to myst 1.1.54
- b739fd6: Do not error on optional checks

## 0.8.54

### Patch Changes

- b881093: Changed directive type to camelcase
- 504c3a2: Added built-in custom directives via curvenote plugin. First two directives added (articles, collections)

## 0.8.53

### Patch Changes

- 800cbfd: Prioritize default collections on selection
- 1573287: Comment updates
- 17de0cd: Add types to submit log and api responses
- e86db56: Allow user to set curvenote to anonymous session
- 896433d: Do not prompt on --yes option, fail instead
- e86db56: Fix 'Bearer undefined' bug
- e86db56: Select API urls based on resolved url

## 0.8.52

### Patch Changes

- 7c938bf: Fix for build versions on the preview server

## 0.8.51

### Patch Changes

- 297b453: Fix submissions with existing drafts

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
- 762d603: Do not warn on duplicate kind during resubmit
- 18b8d1d: Update work post from key -> cdn_key
- 762d603: Allow cdn upload on submit with env variable

## 0.8.47

### Patch Changes

- 08be003: Add maxSize webp option to cli and default to larger value for deploy/submit
- 89ef920: Fix init to correctly pull project
- 89ef920: Fix to curvenote init to ensure that the project gets pulled from remote link
- b6254cd: Run the same checks on check and submit

## 0.8.46

### Patch Changes

- ade8b1e: Enable correct checking for submission permissions and duplicate keys

## 0.8.45

### Patch Changes

- ba71206: Bump `mystmd`

## 0.8.44

### Patch Changes

- 457f4b7: Some cli commands should skip project loading
- 47a1009: `curvenote submit` now uses the sites API for uploads, draft submissions by default go to temporary cdn, uploads will re-try 3 times, and can optionally also try to resume

## 0.8.43

### Patch Changes

- 445122d: Add id/github to project config on init
- 640dd94: Add jats and meca to export/clean cli
- 7b3d44a: Consume session fetch and https proxy updates from myst
- 640dd94: Add typst export to curvenote cli

## 0.8.42

### Patch Changes

- db892aa: await projectFromPath generation
- b18c8a3: 🔑 key based submissions, auto detect git repo and read source data
- e5a3f0e: CLI now uses the new api endpoints at `sites.curvenote.com`
- 1dfe158: Submitted works now have a job id sent with them, and the cli uses the job lifecycle more fully, creating a job and updating it
- c9c84da: Update to myst v1.1.43

## 0.8.41

## 0.8.40

### Patch Changes

- 47bbf26: Simplify packaging of curvenote for faster install times

## 0.8.39

### Patch Changes

- 5a4a346: Add check results to job results and `curvenote.submit.log`

## 0.8.38

### Patch Changes

- eebf3ef: During submit the SubmissonKind checks are run, a check report is displayed and a json copy is uploaded to cdn with the site
- 093e75b: Fix check output when all successful
- e6c11bb: Add checks to plugin interface
- a4ba250: Collect programmatic logs for submission

## 0.8.37

### Patch Changes

- 0dd7061: Update to myst 1.1.40

## 0.8.36

### Patch Changes

- 84752f6: Added `--draft` option to submit workflow, along with more options to include GitHub oriented source information

## 0.8.35

### Patch Changes

- 7bfeb75: Enable users to update another's submission if they are in the same curvenote team
- fb07682: Additional change to ensure flat projects when `sync.clone` is used from the client library.
- ee2db32: Improves auth & token cli to handle mulitple tokens
- 1c720b9: Adding prompt to protect against unintended overwrite of local files during `curvenote clone`

## 0.8.34

### Patch Changes

- ffd5cbe: `curvenote init` now creates a flat project/site when initializing from curvenote. This brings behaviour into line with initializing from a local folder.

## 0.8.33

### Patch Changes

- 49e8ccf4: Consume myst v1.1.34

## 0.8.32

### Patch Changes

- 139843ac: On pull, tags on the article block are mapped into the keywords frontmatter field

## 0.8.31

### Patch Changes

- 16ddad2f: Move common into curvenote deps
- a2a30dd1: Move to myst 1.1.33

## 0.8.30

### Patch Changes

- 61f1f7a: Move to myst 1.1.27
- 8cb1507: Update to myst v1.1.31

## 0.8.29

### Patch Changes

- 5a4b4d54: `curvenote submit` now makes an explicit check for a user's access rights, prior to starting the build and submission process.

## 0.8.28

### Patch Changes

- b0fb12ae: Added `curvenote submissions list`
- b0fb12ae: Added `curvenote submit` in place of `curvenote works create` & `curvenote works submit`

## 0.8.27

### Patch Changes

- 18bc3bd5: Consume MyST config loading changes
- 3d74ae41: Now using `cdn` and `key` when handling works and submissions
- 18bc3bd5: Export some deploy / publish utils

## 0.8.26

### Patch Changes

- b9ad6717: Save clones on session

## 0.8.25

### Patch Changes

- f450ec90: `works create` now triggers a clean rebuild of the exports and site
- 78647fb7: Aligned `init --write-toc` behaviour with mystmd

## 0.8.24

### Patch Changes

- 6733e6b0: Enabled local and staging environments via token api claim.
- 9d022d0e: Added `works` command and enabled work creation and venue (journal) submission to curvenote's staging journal deployment.

## 0.8.23

### Patch Changes

- 11bd87bd: Modify checks so they run on a MyST project, not a single file

## 0.8.22

### Patch Changes

- e210119c: Extending mimetype support for file writing via the mime-types package.

## 0.8.21

### Patch Changes

- d0a4fb74: Update curvenote exports for check functions

## 0.8.20

### Patch Changes

- f418c3f9: Add check functionality to cli for manuscript validation

## 0.8.19

### Patch Changes

- 9b59c23f: Fix oxa links in site build

## 0.8.18

### Patch Changes

- 7715d21: Update to myst 1.1.10

## 0.8.17

### Patch Changes

- 006be64: Update to v1.1.6

## 0.8.16

### Patch Changes

- Updates to mystmd

## 0.8.15

### Patch Changes

- 9f3f15d: Update myst-cli

## 0.8.14

### Patch Changes

- 450c9ab: Fix project path when exporting from a curvenote url
- 450c9ab: Return all temp folders and log files from export functions

## 0.8.13

### Patch Changes

- b122528: Update to esm modules
- 9548cdf: Updates to myst 0.1.31
- Updated dependencies [b122528]
- Updated dependencies [9548cdf]
  - @curvenote/blocks@1.5.24

## 0.8.12

### Patch Changes

- 9c0ddd6: Update to myst 0.1.30

## 0.8.11

### Patch Changes

- 70c88f5: Update to myst 0.1.29

## 0.8.10

### Patch Changes

- 2090f1e: Update myst to 0.1.28
- Updated dependencies [2090f1e]
  - @curvenote/blocks@1.5.23

## 0.8.9

### Patch Changes

- 5ca33fd: Updates to myst
- Updated dependencies [5ca33fd]
  - @curvenote/blocks@1.5.22

## 0.8.8

### Patch Changes

- 75601d2: Add --domain option to deploy for alternative domain

## 0.8.7

### Patch Changes

- 2646bf7: Upgrade to myst 0.1.19
- Updated dependencies [2646bf7]
  - @curvenote/blocks@1.5.21

## 0.8.6

### Patch Changes

- b2480fd: Upgrade to myst 0.1.17
- Updated dependencies [b2480fd]
  - @curvenote/blocks@1.5.20

## 0.8.5

### Patch Changes

- 5339cb0: Upgrade to mystjs 0.1.15
- Updated dependencies [5339cb0]
  - @curvenote/blocks@1.5.19

## 0.8.4

### Patch Changes

- b10b327: Updates to SVG in PDF and Word documents.
- Upgrade to myst 0.1.8
- 6041700: Consume myst-cli for site build, clean commands
- Updated dependencies [6041700]
  - @curvenote/blocks@1.5.18

## 0.8.3

### Patch Changes

- b8a97ee: Add part to block export
- fea62f2: Fix oxa exports so artifacts are correctly built by mystjs
  Provide function to reload the session object
- Updated dependencies [2d4bfbf]
- Updated dependencies [b8a97ee]
  - @curvenote/blocks@1.5.17

## 0.8.2

### Patch Changes

- Updated dependencies [68d411e]
  - @curvenote/site-common@0.0.18
  - myst-cli@0.0.4

## 0.8.1

### Patch Changes

- Updated dependencies
  - @curvenote/site-common@0.0.17
  - myst-cli@0.0.3

## 0.8.0

### Minor Changes

- 9c2be36: Change to an external theme server

### Patch Changes

- 1591111: Allow DOI checking to work offline, and fail with error that is not fatal
- 004dbcc: Ensure that bibtex folder is always created before write
- e3a2d05: Split standalone myst cli out of curvenote cli
- Updated dependencies [dbb283c]
- Updated dependencies [e3a2d05]
- Updated dependencies [de034db]
- Updated dependencies [e3a2d05]
- Updated dependencies [c9889c0]
- Updated dependencies [e3a2d05]
  - jtex@0.0.6
  - @curvenote/blocks@1.5.16
  - myst-config@0.0.2
  - @curvenote/site-common@0.0.16
  - intersphinx@0.0.3
  - myst-cli@0.0.2

## 0.7.1

### Patch Changes

- d999beb: Update card directive to not include title if not provided
- Updated dependencies [7808157]
- Updated dependencies [6c2ea00]
  - myst-transforms@0.0.7
  - jtex@0.0.5

## 0.7.0

### Minor Changes

- Major improvements to export functionality for tex, pdf, and word.

### Patch Changes

- Updated dependencies [4d560d1]
- Updated dependencies [4d560d1]
- Updated dependencies [c1f9051]
  - jtex@0.0.4
  - myst-to-tex@0.0.5
  - citation-js-utils@0.0.10

## 0.6.24

### Patch Changes

- 9f29922: Write intersphinx objects.inv on site build
- 438cb2d: Images and cards improved handling including height prop
- 7f11596: Deduplicate SiteConfig, SiteManifest types/validation
- ff79e9f: Pass construct and pass bib file directly to jtex
- Updated dependencies [a8e68ec]
- Updated dependencies [9b1fa05]
- Updated dependencies [b96c7a4]
- Updated dependencies [7f11596]
- Updated dependencies [ff79e9f]
- Updated dependencies [9b1fa05]
  - myst-transforms@0.0.6
  - intersphinx@0.0.2
  - @curvenote/blocks@1.5.15
  - @curvenote/site-common@0.0.15
  - jtex@0.0.3

## 0.6.23

### Patch Changes

- The package myst-utils was renamed to myst-common, we missed registering this by 7 hours. Super annoying, but it needs a bump across all packages.
- Updated dependencies
  - @curvenote/blocks@1.5.15
  - citation-js-utils@0.0.10
  - myst-frontmatter@0.0.2
  - intersphinx@0.0.2
  - jtex@0.0.3
  - myst-to-tex@0.0.4
  - myst-transforms@0.0.5
  - myst-common@0.0.3
  - @curvenote/site-common@0.0.14
  - simple-validators@0.0.2

## 0.6.22

### Patch Changes

- 327c19c: Introduce new link transforms for internal and external protocols including dois, rrids, wiki, and myst.
- de062e5: Add mermaid diagrams
- edf10cd: Introduce delete role for strikeout text
- a431f10: Explicitly set writeFolder for image copying during AST transformation
- edf10cd: Add dropdown class to admonitions
- 631ee7c: Create intersphinx package
- 5460169: Add intersphinx interoperability (read) as well as markdown links syntax for referencing.
- 327c19c: Deprecate rrid and wiki roles in favor of link syntax
- Updated dependencies [327c19c]
- Updated dependencies [6b4c188]
- Updated dependencies [a431f10]
- Updated dependencies [f6ad6c9]
- Updated dependencies [2f6e43a]
- Updated dependencies [f6ad6c9]
- Updated dependencies [edf10cd]
- Updated dependencies [f6ad6c9]
- Updated dependencies [631ee7c]
- Updated dependencies [5460169]
- Updated dependencies [2b85858]
  - myst-transforms@0.0.4
  - jtex@0.0.2
  - myst-to-tex@0.0.3
  - myst-common@0.0.2
  - @curvenote/site-common@0.0.13

## 0.6.21

### Patch Changes

- Updates to linking of packages

## 0.6.20

### Patch Changes

- 241154b: Improve logging around TOC, licenses, and npm
- 619328f: Improve cross-referencing of content in a book
- 8f87d52: Tab items can have whitespace in titles
- 619328f: Migrate to using vfile error reporting for some of the file errors
- 619328f: Bring transforms into the frontend to allow for improved demo component
- 619328f: Add wikipedia hover links
- 3099109: If frontmatter is the only block, it will now be removed
- Updated dependencies [619328f]
- Updated dependencies [619328f]
- Updated dependencies [619328f]
  - myst-transforms@0.0.2

## 0.6.19

### Patch Changes

- 4b5a4c9: Fetch bibliography items from remote URLs
- 9423af0: Add a `--keep-host` option for curvenote serve and by default use localhost for the value of the HOST environment variable.

## 0.6.18

### Patch Changes

- 58adf87: Added consistent-type-imports eslint rule
- 9ae455e: Improve install of @cuvenote/blocks in the monorepo
- Updated dependencies [58adf87]
- Updated dependencies [9ae455e]
  - @curvenote/blocks@1.5.14
  - citation-js-utils@0.0.9

## 0.6.17

### Patch Changes

- e29e889: Add blocks to monorepo, improve linting for development in other monorepos
- 2b15752: Change NPM requirements for >=7 and remove crossenv
- Updated dependencies [e29e889]
  - @curvenote/blocks@1.5.13
  - citation-js-utils@0.0.8

## 0.6.16

### Patch Changes

- c3fe4b6: Catch citation errors from stopping the build
- 3182d24: Support PDF images in html
- 54f2c4d: SI Units and chemical formulas as basic extensions
- Updated dependencies [1544132]
  - citation-js-utils@0.0.7

## 0.6.15

### Patch Changes

- 87ff5a2: Respect hidden documents in the navigation when pulling or cloning

## 0.6.14

### Patch Changes

- e66b049: Print versions on errors
- da41124: Add `mbox` support for math renderers
- e66b049: Remove write-toc option from the start command
- 3d68483: Update to mystjs 0.0.13
- e66b049: Remove the debug file output option
- 56a4682: Update mystjs to support colon fences
- ae093f6: Move `curvenote build` to the main CLI service
- ee7b327: Support adding a title on relative links to files
- 5cf656c: Update language around curvespace --> website
- b6dcd75: Relative links in `--write-toc` option
- 068bea8: Pull content for a single document
- 40fe45d: Look up all bibtex files on the current tree
- 53b3bec: Introduce `strict` and `check-links` parameters for the build process that can stop the build
- 367b3d5: Allow CLI to run on node v12
- 322574d: Update links in readme and CRT contributor roles
- e66b049: Make the curvenote --branch flag require an argument

## 0.6.13

### Patch Changes

- d220c0d: Never return empty slugs when removing enumeration

## 0.6.12

### Patch Changes

- e048508: Include directive should return if file doesn't exist

## 0.6.11

### Patch Changes

- 01f73de: - `include` added as a directive
  - `tab-set` and `tab-item` added as directives
- fb1364b: Recognize GitHub urls for images
- bc337d0: Added a MyST Demo Component
- b91c836: WebP translation is now only called on png, jpg, jpeg, tiff, or gif

## 0.6.10

### Patch Changes

- 0568d3b: Clone recursively when using locally.

## 0.6.9

### Patch Changes

- Fix bug for including fetch for downloading notebooks
- 801f7c7: Improve logging messages for errors in debug mode.

## 0.6.8

### Patch Changes

- c7830a4: Improve CI logging

## 0.6.7

### Patch Changes

- 53458c6: Logo can be missing for deploy

## 0.6.6

### Patch Changes

- e55abd4: The `curvenote clone` option can now take a -y flag to take the default path.
- 79707eb: Allow the logo to fail to exist, without stopping the site build
- 8ed82ad: Improve clone function to use remote config
- 0a1509c: Add remote site config to list of models that can be fetched from the curvenote API
- 1b23694: Update typescript and @curvenote/blocks
- 3fe1207: Allow project lookup with `@team/name` in addition to links
- Updated dependencies [0a1509c]
- Updated dependencies [1b23694]
  - @curvenote/blocks@1.5.9
  - citation-js-utils@0.0.6

## 0.6.5

### Patch Changes

- e3dcb6e: Replace a process.exit(1) with error in exported function outside CLI

## 0.6.4

### Patch Changes

- 444743f: Update the build to use `esbuild` as well as move all files to `ts` (no `xml` or `json`).

## 0.6.3

### Patch Changes

- c02461d: Expose `thumbnailOptimized` on the config passed to the renderer
- c02461d: Improve teh error message for image writing in thumbnails and normal images
- 3607491: Add alt text to images based on figure captions

## 0.6.2

### Patch Changes

- 40cf170: Deploy functions were split into two functions (#275)
- d89a0d8: `sourceUrl` has been renamed to `urlSource` for consistency with `urlOptimized`, this is backwards compatible.

## 0.6.1

### Patch Changes

- e00c445: Update images for npm publish, and improve terminology.
- 45e7cb6: Introduce `thumbnailOptimized` using webp and create images that have a srcset in the web output.

## 0.6.0

### Minor Changes

- 5655b82: Moved to packaging the CLI as a bundle and curve.space served as a monorepo.
