# @curvenote/check-definitions

## 0.20.2

## 0.20.1

## 0.20.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Checks step shows one list in the kind's order, and a row stays in its place once it is fixed. Every author row opens the author editor: Review when it passes, Edit authors when it doesn't. A new ORCID row names each author without an ORCID. In the Summary, Checks keeps one line saying what is missing. The CLI's ORCID check now counts an ORCID of only spaces as missing. To add the ORCID check to an existing site, an admin adds `authors-have-orcid` with `optional: true` to a kind in the site's kind settings. An optional check in the kind shows a Recommended tag in Checks and no longer counts as missing in the steps menu or Summary. The draft form hides the Integrity block when no integrity check ran on the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Corresponding author check now passes only for the author marked as corresponding, who needs an email. On the Checks step of a submission an email on an unmarked author no longer counts, the phone and contact details no longer fall back to the first author with an email, and the button reads "Set corresponding author". `curvenote check` keeps MyST's default, which marks the first author with an email when nobody is marked.

## 0.19.2

## 0.19.1

## 0.19.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/check-definitions` defines five more checks a venue's kind can list: `title-exists`, `authors-corresponding-phone`, `funding-exists`, `license-exists` and `competing-interests-exist`. It exports plain-field validators for them and for `abstract-exists` (`validateTitleExists`, `validateAbstractExists`, `validateFundingExists`, `validateLicenseExists`, `validateCompetingInterestsExist`, `validateCorrespondingAuthorPhone`), plus `correspondingAuthor`, which picks the author marked corresponding, else the first author with an email. `authors-corresponding` now fails when the author marked corresponding has no email, instead of passing on another author's email.

  `@curvenote/check-implementations` runs the five new checks in `curvenote check` from the project's MyST frontmatter; `competing-interests-exist` also finds a `competing_interests` part in the document, the way `abstract-exists` finds the abstract.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `@curvenote/check-definitions` exports `validateAuthorsExist`, `validateCorrespondingAuthor` and `validateAuthorsHaveAffiliations`, which run the three author checks on a list of authors without a MyST session, so the server can run the same checks the CLI runs. It also exports the `pass`, `fail` and `error` result helpers. `curvenote check` runs its author checks through these validators, with the same results as before.

## 0.18.2

## 0.18.1

## 0.18.0

## 0.17.7

## 0.17.6

## 0.17.5

## 0.17.4

## 0.17.3

## 0.17.2

## 0.17.1

## 0.17.0

## 0.16.5

## 0.16.4

### Patch Changes

- [#953](https://github.com/curvenote/curvenote/pull/953) [`90b68fe`](https://github.com/curvenote/curvenote/commit/90b68fe472ba87ef1dee276c92ffdf1128ae0d03) Thanks [@fwkoch](https://github.com/fwkoch)! - Add exports-exist check

## 0.16.3

## 0.16.2

## 0.16.1

## 0.16.0

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `lint:format:fix` where missing and refresh internal dependency ranges (no API changes).

## 0.15.2

## 0.15.1

## 0.1.3

## 0.1.2

### Patch Changes

- [#810](https://github.com/curvenote/curvenote/pull/810) [`9926a28`](https://github.com/curvenote/curvenote/commit/9926a288c478136718033a7394f305dac4df1a2c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume latest mystmd packages for anywidget

## 0.1.1

### Patch Changes

- [#756](https://github.com/curvenote/curvenote/pull/756) [`87bde5f`](https://github.com/curvenote/curvenote/commit/87bde5fed45ce5ff555345a20801b5837e5ca004) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump `myst-*` deps

## 0.1.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

## 0.0.29

### Patch Changes

- [#734](https://github.com/curvenote/curvenote/pull/734) [`1c8ccb9`](https://github.com/curvenote/curvenote/commit/1c8ccb9ebd80cee00132d44684edd506e15a600c) Thanks [@fwkoch](https://github.com/fwkoch)! - Consume myst@1.6.3

## 0.0.28

### Patch Changes

- b0f9eaf: Bump myst package versions

## 0.0.27

## 0.0.26

### Patch Changes

- b430454: Bump myst versions

## 0.0.25

### Patch Changes

- 2a28d5d: Update myst and dependencies

## 0.0.24

### Patch Changes

- 20d9914: Update packages

## 0.0.23

## 0.0.22

## 0.0.21

## 0.0.20

## 0.0.19

## 0.0.18

## 0.0.17

### Patch Changes

- b7d2294: Upgrade dependencies
- b7d2294: Allow references without DOIs to be explicitly ignored

## 0.0.16

### Patch Changes

- 37d1ab3: Add word count check
- 37d1ab3: Add check for number of figures/tables/etc

## 0.0.15

## 0.0.14

### Patch Changes

- 220bc90: Bump dependencies

## 0.0.13

## 0.0.12

### Patch Changes

- 8ad45e6: Moved basic types for checks into `@curvenote/check-definitions` so that front ends do not need to import `@curvenote/check-implementations`

## 0.0.11

## 0.0.10

### Patch Changes

- 534cf9b: Add doi check
- 534cf9b: Add DOI checks

## 0.0.9

## 0.0.8

## 0.0.7

## 0.0.6

### Patch Changes

- 6891a2c: Bump all myst deps

## 0.0.5

### Patch Changes

- 15ef4e5: Upgrade to latest `myst-*`, `@myst-theme/*`
- 4b158d1: bump `myst-*` and `@myst-theme`
