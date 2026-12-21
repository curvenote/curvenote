# @curvenote/nbtx

## 2.0.0

### Major Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Update uuid to v14. The v4 API used by nbtx is unchanged, but uuid now ships as ESM-only and expects a global crypto implementation. The package requires Node.js 20.19 or later in the Node 20 line, or Node.js 22.12 or later, so its CommonJS entry point can load ESM dependencies.

## 1.0.2

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `lint:format:fix` where missing and refresh internal dependency ranges (no API changes).

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/blocks@1.6.3

## 1.0.1

### Patch Changes

- [#881](https://github.com/curvenote/curvenote/pull/881) [`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Bump myst to v1.9.0

## 1.0.0

### Minor Changes

- [#746](https://github.com/curvenote/curvenote/pull/746) [`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - myst packages, align typescript builds and config and fix type issues. Adopting this version of myst means switching to V3 AST.

### Patch Changes

- Updated dependencies [[`4f55fe9`](https://github.com/curvenote/curvenote/commit/4f55fe9994bfbf75360e2af97039c2d4888efacd)]:
  - @curvenote/blocks@1.6.0

## 0.1.16

### Patch Changes

- 2a28d5d: Update myst and dependencies
- Updated dependencies [2a28d5d]
  - @curvenote/blocks@1.5.28

## 0.1.15

### Patch Changes

- 2090f1e: Update myst to 0.1.28
- Updated dependencies [2090f1e]
  - @curvenote/blocks@1.5.23

## 0.1.14

### Patch Changes

- b2480fd: Upgrade to myst 0.1.17
- Updated dependencies [b2480fd]
  - @curvenote/blocks@1.5.20

## 0.1.13

### Patch Changes

- 6041700: Bump dependency versions
- Updated dependencies [6041700]
  - @curvenote/blocks@1.5.18

## 0.1.12

### Patch Changes

- 0e3a511: Move @curvenote/nbtx --> nbtx
