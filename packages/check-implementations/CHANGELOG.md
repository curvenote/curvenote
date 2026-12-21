# @curvenote/check-implementations

## 0.20.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.20.2

## 0.20.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.20.1

## 0.20.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Checks step shows one list in the kind's order, and a row stays in its place once it is fixed. Every author row opens the author editor: Review when it passes, Edit authors when it doesn't. A new ORCID row names each author without an ORCID. In the Summary, Checks keeps one line saying what is missing. The CLI's ORCID check now counts an ORCID of only spaces as missing. To add the ORCID check to an existing site, an admin adds `authors-have-orcid` with `optional: true` to a kind in the site's kind settings. An optional check in the kind shows a Recommended tag in Checks and no longer counts as missing in the steps menu or Summary. The draft form hides the Integrity block when no integrity check ran on the version.

- Updated dependencies:
  - @curvenote/check-definitions@0.20.0

## 0.19.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.19.2

## 0.19.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.19.1

## 0.19.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/check-definitions` defines five more checks a venue's kind can list: `title-exists`, `authors-corresponding-phone`, `funding-exists`, `license-exists` and `competing-interests-exist`. It exports plain-field validators for them and for `abstract-exists` (`validateTitleExists`, `validateAbstractExists`, `validateFundingExists`, `validateLicenseExists`, `validateCompetingInterestsExist`, `validateCorrespondingAuthorPhone`), plus `correspondingAuthor`, which picks the author marked corresponding, else the first author with an email. `authors-corresponding` now fails when the author marked corresponding has no email, instead of passing on another author's email.

  `@curvenote/check-implementations` runs the five new checks in `curvenote check` from the project's MyST frontmatter; `competing-interests-exist` also finds a `competing_interests` part in the document, the way `abstract-exists` finds the abstract.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/check-definitions` exports `validateAuthorsExist`, `validateCorrespondingAuthor` and `validateAuthorsHaveAffiliations`, which run the three author checks on a list of authors without a MyST session, so the server can run the same checks the CLI runs. It also exports the `pass`, `fail` and `error` result helpers. `curvenote check` runs its author checks through these validators, with the same results as before.

- Updated dependencies:
  - @curvenote/check-definitions@0.19.0

## 0.18.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.2

## 0.18.1

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `curvenote check` keeps a check optional when the site's kind sets it to warn. A failing result can still make a required check optional (an `error_rules` ignore), but can no longer make an optional one required, so a dead link under a kind that warns on Links Resolve no longer fails the check.

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.1

## 0.18.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.0

## 0.17.7

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.7

## 0.17.6

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.6

## 0.17.5

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.5

## 0.17.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.4

## 0.17.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.3

## 0.17.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.2

## 0.17.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.1

## 0.17.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.17.0

## 0.16.5

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.16.5

## 0.16.4

### Patch Changes

- [#953](https://github.com/curvenote/curvenote/pull/953) [`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03) Thanks [@fwkoch](https://github.com/fwkoch)! - Add exports-exist check

- [#953](https://github.com/curvenote/curvenote/pull/953) [`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03) Thanks [@fwkoch](https://github.com/fwkoch)! - Add filename to word-count check message

- Updated dependencies [[`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03)]:
  - @curvenote/check-definitions@0.16.4

## 0.16.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.16.3

## 0.16.2

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.16.2

## 0.16.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.16.1

## 0.16.0

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `lint:format:fix` where missing and refresh internal dependency ranges (no API changes).

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/check-definitions@0.16.0

## 0.15.2

### Patch Changes

- [#881](https://github.com/curvenote/curvenote/pull/881) [`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump myst to v1.9.0

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.1

## 0.1.3

### Patch Changes

- [`a28efe5`](https://github.com/curvenote/curvenote/commit/a28efe58b1941be0a1176643e45684f49efa5aa6) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Only check cards as links when a url field is defined fixing a fatal crash during `curvenote check`.

- Updated dependencies []:
  - @curvenote/check-definitions@0.1.3

## 0.1.2

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

- Updated dependencies [[`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c)]:
  - @curvenote/check-definitions@0.1.2

## 0.1.1

### Patch Changes

- [#756](https://github.com/curvenote/curvenote/pull/756) [`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump `myst-*` deps

- Updated dependencies [[`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004)]:
  - @curvenote/check-definitions@0.1.1

## 0.1.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

### Patch Changes

- Updated dependencies [[`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd)]:
  - @curvenote/check-definitions@0.1.0

## 0.0.29

### Patch Changes

- [#734](https://github.com/curvenote/curvenote/pull/734) [`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume myst@1.6.3

- Updated dependencies [[`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c)]:
  - @curvenote/check-definitions@0.0.29

## 0.0.28

### Patch Changes

- b0f9eaf: Bump myst package versions
- Updated dependencies [b0f9eaf]
  - @curvenote/check-definitions@0.0.28

## 0.0.27

### Patch Changes

- 0c62f02: Update parts logic in check immplementations
  - @curvenote/check-definitions@0.0.27

## 0.0.26

### Patch Changes

- b430454: Bump myst versions
- Updated dependencies [b430454]
  - @curvenote/check-definitions@0.0.26

## 0.0.25

### Patch Changes

- 2a28d5d: Update myst and dependencies
- Updated dependencies [2a28d5d]
  - @curvenote/check-definitions@0.0.25

## 0.0.24

### Patch Changes

- 20d9914: Update packages
- Updated dependencies [20d9914]
  - @curvenote/check-definitions@0.0.24

## 0.0.23

### Patch Changes

- 2ed6ef4: Fix double doi.org url issue
  - @curvenote/check-definitions@0.0.23

## 0.0.22

### Patch Changes

- ba1584b: Limit concurrent requests to doi.org
  - @curvenote/check-definitions@0.0.22

## 0.0.21

### Patch Changes

- a5a5301: Modify link checks to be more strict if doi is encountered
- a5a5301: Modify doi checks to be permissive if doi resolves on any service
  - @curvenote/check-definitions@0.0.21

## 0.0.20

### Patch Changes

- 655a5c7: Return optional failure for dois that exist but do not resolve
  - @curvenote/check-definitions@0.0.20

## 0.0.19

### Patch Changes

- 7b30332: Respect config error_rules in link check
- 7b30332: Add aliases for allowed config error_rules
  - @curvenote/check-definitions@0.0.19

## 0.0.18

### Patch Changes

- @curvenote/check-definitions@0.0.18

## 0.0.17

### Patch Changes

- b7d2294: Upgrade dependencies
- b7d2294: Allow references without DOIs to be explicitly ignored
- Updated dependencies [b7d2294]
- Updated dependencies [b7d2294]
  - @curvenote/check-definitions@0.0.17

## 0.0.16

### Patch Changes

- 37d1ab3: Add word count check
- 37d1ab3: Consume updated myst citation functionality for doi check
- 37d1ab3: Add check for number of figures/tables/etc
- Updated dependencies [37d1ab3]
- Updated dependencies [37d1ab3]
  - @curvenote/check-definitions@0.0.16

## 0.0.15

### Patch Changes

- 70fdb1f: Removed inaccessible type
  - @curvenote/check-definitions@0.0.15

## 0.0.14

### Patch Changes

- 220bc90: Bump dependencies
- Updated dependencies [220bc90]
  - @curvenote/check-definitions@0.0.14

## 0.0.13

### Patch Changes

- 5ea7489: Update the help messages and remove requirement on failed bibtex on DOI check
  - @curvenote/check-definitions@0.0.13

## 0.0.12

### Patch Changes

- 8ad45e6: Moved basic types for checks into `@curvenote/check-definitions` so that front ends do not need to import `@curvenote/check-implementations`
- Updated dependencies [8ad45e6]
  - @curvenote/check-definitions@0.0.12

## 0.0.11

### Patch Changes

- 885cef4: Align `unist-util-select` with other myst dependencies
  - @curvenote/check-definitions@0.0.11

## 0.0.10

### Patch Changes

- 534cf9b: Add doi check
- 534cf9b: Add DOI checks
- Updated dependencies [534cf9b]
- Updated dependencies [534cf9b]
  - @curvenote/check-definitions@0.0.10

## 0.0.9

### Patch Changes

- 57fa7c9: Revert `p-limit`
  - @curvenote/check-definitions@0.0.9

## 0.0.8

### Patch Changes

- b2369e2: Moved myst deps to plain dependencies, not peer deps
  - @curvenote/check-definitions@0.0.8

## 0.0.7

### Patch Changes

- fcc7854: 🛠 fix dep peer/dev dep
  - @curvenote/check-definitions@0.0.7

## 0.0.6

### Patch Changes

- 6891a2c: Bump all myst deps
- Updated dependencies [6891a2c]
  - @curvenote/check-definitions@0.0.6

## 0.0.5

### Patch Changes

- 15ef4e5: Upgrade to latest `myst-*`, `@myst-theme/*`
- 4b158d1: bump `myst-*` and `@myst-theme`
- Updated dependencies [15ef4e5]
- Updated dependencies [4b158d1]
  - @curvenote/check-definitions@0.0.5

## 0.0.2

### Patch Changes

- ea40eee: Get all warnings from cloned sessions, not just initial session
  - @curvenote/check-definitions@0.0.2
