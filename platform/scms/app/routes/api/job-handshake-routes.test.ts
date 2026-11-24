/* eslint-disable import/no-extraneous-dependencies */
/**
 * A job handshake is honoured only by the route handlers that a worker actually calls.
 *
 * This reads the source of every place a route handler can live (the SCMS app routes, the sites
 * package, every extension package and plugin that is on disk) and lists each (file, exported
 * handler) that mentions `allowJobHandshake` or `allowHandshake`, in any form: `allowJobHandshake:
 * true`, `allowJobHandshake: flag` or the shorthand `{ allowJobHandshake }`. Only a literal
 * `: false` is not an opt-in. The list must be exactly the seven
 * listed below. A new opt-in fails this test until the
 * list below is edited, so it is seen in review.
 *
 * It also reads scms-server's backend, where the option is defined: every mention there must be one
 * of the definitions in ALLOWED_BACKEND_MENTIONS, so a wrapper cannot opt its callers in unseen.
 *
 * Submodule extensions may be absent (CI without the private submodules): missing directories are
 * skipped.
 *
 * Model: packages/render-base/src/no-myst-theme.test.ts (text scan).
 */
import path from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  CURVENOTE_DIR,
  SCAN_TIMEOUT_MS,
  handlerRoots,
  readSources,
  relToCurvenote,
  sourceFiles,
} from '../../../tests/guards/routeSources';

const EXPECTED_OPT_INS = [
  'platform/scms/app/routes/api/v1.jobs.$jobId.tsx#action',
  'platform/scms/app/routes/api/v1.jobs.$jobId.tsx#loader',
  'platform/scms/app/routes/api/v1.sites.$siteName.submissions.$submissionId.status.tsx#action',
  'platform/scms/app/routes/api/v1.uploads.commit.tsx#action',
  'platform/scms/app/routes/api/v1.uploads.stage.tsx#action',
  'platform/scms/app/routes/api/v1.works.$workId.versions.$workVersionId.contains.tsx#action',
  'platform/scms/app/routes/api/v1.works.$workId.versions.$workVersionId.files.tsx#action',
];

const BACKEND_DIR = 'packages/scms-server/src/backend';

/**
 * Every line of scms-server's backend that may mention the opt-in: where the option is declared,
 * read and passed on. One entry per occurrence.
 */
const ALLOWED_BACKEND_MENTIONS = [
  'context.server.ts: async verifyHandshakeToken(token: string, opts?: { allowJobHandshake?: boolean }) {',
  'context.server.ts: if (!opts?.allowJobHandshake) {',
  'context.server.ts: allowJobHandshake?: boolean;',
  'context.server.ts: await ctx.verifyHandshakeToken(token, { allowJobHandshake: !!opts?.allowJobHandshake });',
  'context.server.ts: opts?: { allowJobHandshake?: boolean },',
  'context.server.ts: const ctx = await withContext<T>(args, { allowJobHandshake: opts?.allowJobHandshake });',
  'context.submission.server.ts: * When `allowHandshake` is true, a valid job handshake token may act without site scopes',
  // The job token opt-in sits beside it; the handshake opt-in is still allowHandshake's
  'context.submission.server.ts: allowHandshake?: boolean;',
  'context.submission.server.ts: if (opts?.allowHandshake || opts?.allowJobToken) {',
  'context.submission.server.ts: allowJobHandshake: !!opts.allowHandshake,',
  'jobTokenContext.server.ts: allowJobHandshake?: boolean;',
  'jobTokenContext.server.ts: return withAPISecureContext(args, { allowJobHandshake: opts.allowJobHandshake });',
  "handshake-guard.server.ts: * `allowJobHandshake`, and on routes bound to a job only when the token's `jobId` and `aud` match",
];

/**
 * Any mention of the option counts except a literal `: false`, so `allowJobHandshake: flag` and
 * the shorthand `{ allowJobHandshake }` are seen.
 */
const MENTION = /\ballow(?:Job)?Handshake\b(\s*:\s*false\b)?/g;
const HANDLER = /export\s+(?:async\s+)?function\s+(\w+)|export\s+const\s+(\w+)\s*=/g;

/** `file#handler` for each opt-in in `src`. */
function optInsIn(rel: string, src: string): string[] {
  const handlers = [...src.matchAll(HANDLER)].map((m) => ({
    index: m.index ?? 0,
    name: m[1] ?? m[2],
  }));
  const found: string[] = [];
  for (const m of src.matchAll(MENTION)) {
    if (m[1]) continue;
    const at = m.index ?? 0;
    const enclosing = handlers.filter((h) => h.index < at).pop();
    found.push(`${rel}#${enclosing?.name ?? '<module>'}`);
  }
  return found;
}

/** `file: trimmed line` for each line of `src` that mentions the option. */
function mentionLines(rel: string, src: string): string[] {
  return src
    .split('\n')
    .filter((line) => new RegExp(MENTION.source).test(line))
    .map((line) => `${rel}: ${line.trim()}`);
}

describe('job handshake opt-ins', () => {
  // The route roots and the backend are read once, here; the tests only match their text
  let rootSources: Map<string, string>;
  let backendSources: Map<string, string>;
  beforeAll(() => {
    rootSources = readSources(
      handlerRoots().flatMap((root) => sourceFiles(path.join(CURVENOTE_DIR, root))),
    );
    backendSources = readSources(sourceFiles(path.join(CURVENOTE_DIR, BACKEND_DIR)));
  }, SCAN_TIMEOUT_MS);

  test('the matcher sees every form of the opt-in', () => {
    const src = [
      'export async function loader(args) {',
      '  return withContext(args, { allowJobHandshake });',
      '}',
      'export async function action(args) {',
      '  await withAPISubmissionContext(args, [], { allowHandshake: flag });',
      '  await withContext(args, { noTokens, allowJobHandshake: true });',
      '  await withContext(args, { allowJobHandshake: false });',
      '}',
    ].join('\n');
    expect(optInsIn('x.ts', src)).toEqual(['x.ts#loader', 'x.ts#action', 'x.ts#action']);
  });

  test('the scan covers the app routes, the sites package and every extension on disk', () => {
    const roots = handlerRoots();
    expect(roots).toContain('platform/scms/app/routes');
    expect(roots).toContain('ee/sites/src');
    for (const root of roots) {
      expect(sourceFiles(path.join(CURVENOTE_DIR, root)).length, root).toBeGreaterThan(0);
    }
  });

  test('exactly the seven handlers a worker calls opt in to a job handshake', () => {
    const found = [...rootSources].flatMap(([file, text]) => optInsIn(relToCurvenote(file), text));
    expect([...new Set(found)].sort()).toEqual([...EXPECTED_OPT_INS].sort());
  });

  test('scms-server backend mentions the opt-in only where it is defined', () => {
    const backend = path.join(CURVENOTE_DIR, BACKEND_DIR);
    const found = [...backendSources].flatMap(([file, text]) =>
      mentionLines(path.relative(backend, file).split(path.sep).join('/'), text),
    );
    expect(found.sort()).toEqual([...ALLOWED_BACKEND_MENTIONS].sort());
  });
});
