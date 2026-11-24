/**
 * Where the guard tests in this directory look: the test and source trees of scms-server, the SCMS
 * app, the sites package and every extension package on disk. Directories that are not checked out
 * are skipped.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root: this file is in packages/scms-server/tests/guards/. */
export const CURVENOTE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..',
);

/** Directories under `curvenote/` matching `pattern` (one `*` per segment). */
function expand(pattern: string): string[] {
  return pattern.split('/').reduce<string[]>(
    (bases, segment) =>
      bases.flatMap((base) => {
        if (segment !== '*') return [path.join(base, segment)];
        const dir = path.join(CURVENOTE_DIR, base);
        if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
        return readdirSync(dir)
          .filter((name) => statSync(path.join(dir, name)).isDirectory())
          .map((name) => path.join(base, name));
      }),
    [''],
  );
}

/** The roots the guards scan, relative to `curvenote/`, present on disk. */
export function scanRoots(): string[] {
  return [
    'packages/scms-server/src',
    'packages/scms-server/tests',
    'platform/scms/app',
    'platform/scms/tests',
    'ee/sites/src',
    ...expand('extensions/*/packages/*/src'),
    ...expand('extensions/*/packages/*/tests'),
  ].filter((rel) => existsSync(path.join(CURVENOTE_DIR, rel)));
}

/**
 * Directories that hold no source: dependencies, build and framework output, coverage reports and
 * deploy trees. The guards never walk into them.
 */
export const NOT_SOURCE_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'build',
  '_build',
  '.react-router',
  '.deploy',
  '.turbo',
  '.cache',
  'coverage',
]);

const filesCache = new Map<string, readonly string[]>();
const textCache = new Map<string, string>();

/**
 * Every TypeScript / JavaScript source under `rel` (relative to `curvenote/`), skipping
 * `NOT_SOURCE_DIRS`. Walked once per test process.
 */
export function sourceFilesUnder(rel: string): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return NOT_SOURCE_DIRS.has(name) ? [] : walk(full);
      return /\.(m?[jt]sx?)$/.test(name) && !name.endsWith('.d.ts') ? [full] : [];
    });
  let files = filesCache.get(rel);
  if (!files) {
    files = walk(path.join(CURVENOTE_DIR, rel));
    filesCache.set(rel, files);
  }
  return [...files];
}

/** A file's text (absolute path), read once per test process. */
export function sourceText(file: string): string {
  let text = textCache.get(file);
  if (text === undefined) {
    text = readFileSync(file, 'utf8');
    textCache.set(file, text);
  }
  return text;
}

/** Generous: a guard's whole-tree read runs once, in a `beforeAll`, on slow runners too. */
export const SCAN_TIMEOUT_MS = 120_000;

/** A path relative to `curvenote/`, with forward slashes. */
export function relToCurvenote(file: string): string {
  return path.relative(CURVENOTE_DIR, file).split(path.sep).join('/');
}

export const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
