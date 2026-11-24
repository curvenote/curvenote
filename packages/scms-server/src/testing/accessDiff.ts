/**
 * The access diff with its test-only hooks: `onTransaction` runs inside each
 * read-only transaction and is handed the transaction client itself, so it is never part of the
 * package's public `runAccessDiff`.
 */
export { runAccessDiffInternal as runAccessDiffWithHooks } from '../backend/accessDiff.server.js';
export type { AccessDiffHooks } from '../backend/accessDiff.server.js';
