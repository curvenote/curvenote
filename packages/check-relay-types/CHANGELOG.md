# @curvenote/check-relay-types

## 0.4.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adds `ImageIntegrityReportWire`, a typed image-integrity summary (four counts, the top score, the threshold, and whether a PDF report and a viewer exist), carried as `image_integrity_report` on a completed processing phase.

## 0.3.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The checks relay supports services that send no webhooks. For clients that poll instead of receiving notifies, `notify_url` is optional on upload for a service whose manifest declares `metadata.delivery: 'polling'` (it stays required for every other), a service instance's `signingSecret` is optional (ingest and configure are refused without one), and `clientKeys` adds one named key per client next to `apiKey`. A new `fileUrlAllowlist` limits the `files[].url` an upload may name (every plugin, when set). The relay's body log no longer prints manuscript text or the query of a signed file link.

## 0.2.1

### Patch Changes

- [#976](https://github.com/curvenote/curvenote/pull/976) [`532ba32`](https://github.com/curvenote/curvenote/commit/532ba327d086c8b85976b986283d052f58a262ff) Thanks [@github-actions](https://github.com/apps/github-actions)! - Extend status payload with recovery hint

## 0.2.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

### Patch Changes

- Updated dependencies [[`e03ac83`](https://github.com/curvenote/curvenote/commit/e03ac838c50aa3939cedca4a91ca0a1b3c604b8a), [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a)]:
  - @curvenote/check-plugin-types@0.2.0
