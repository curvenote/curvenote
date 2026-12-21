# @curvenote/check-relay

## 0.1.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Relay instances take plugin-specific `options`, passed to the plugin as `credentials.options`.

### Patch Changes

- Updated dependencies:
  - @curvenote/check-relay-types@0.4.0

## 0.1.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The checks relay supports services that send no webhooks. For clients that poll instead of receiving notifies, `notify_url` is optional on upload for a service whose manifest declares `metadata.delivery: 'polling'` (it stays required for every other), a service instance's `signingSecret` is optional (ingest and configure are refused without one), and `clientKeys` adds one named key per client next to `apiKey`. A new `fileUrlAllowlist` limits the `files[].url` an upload may name (every plugin, when set). The relay's body log no longer prints manuscript text or the query of a signed file link.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - On Vercel, the relay answers paths deeper than `/api/<one segment>` (such as `/api/v1/services`): a rewrite in its `vercel.json` sends every path to the app, where before Vercel returned its own 404.

- Updated dependencies:
  - @curvenote/check-relay-types@0.3.0
  - @curvenote/check-plugin-types@0.3.0

## 0.0.2

### Patch Changes

- [#869](https://github.com/curvenote/curvenote/pull/869) [`1269078`](https://github.com/curvenote/curvenote/commit/126907871fe3aee4e93e197780cec22f2c36c1d6) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add aggresive caching on logos

## 0.1.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`e03ac83`](https://github.com/curvenote/curvenote/commit/e03ac838c50aa3939cedca4a91ca0a1b3c604b8a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Moved relay assets path under /api prefix

- Updated dependencies [[`e03ac83`](https://github.com/curvenote/curvenote/commit/e03ac838c50aa3939cedca4a91ca0a1b3c604b8a), [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a)]:
  - @curvenote/check-relay-plugin-echo@0.2.0
  - @curvenote/check-plugin-types@0.2.0
  - @curvenote/check-relay-types@0.2.0
