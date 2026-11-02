import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';

const SRC = dirname(fileURLToPath(import.meta.url));

/** The only packages server code may load through `@curvenote/scms-core/server`. */
const ALLOWED = new Set(['zod', '@curvenote/scms-db', '@curvenote/common']);

/** Value imports and re-exports (type-only ones are erased, so they don't count). */
const IMPORT = /(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/g;

function resolveLocal(from: string, spec: string): string | undefined {
  // Assets (svg, css, images) carry no imports.
  if (/\.(svg|css|png|jpe?g|webp|json)(\?.*)?$/.test(spec)) return undefined;
  const base = resolve(dirname(from), spec.replace(/\.js$/, ''));
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${spec} from ${from}`);
}

/** Bare packages reached from an entry file, following relative imports. */
function packagesReachedFrom(entry: string): Map<string, string> {
  const packages = new Map<string, string>();
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const [, spec] of code.matchAll(IMPORT)) {
      if (spec.startsWith('.')) {
        const local = resolveLocal(file, spec);
        if (local) queue.push(local);
      } else if (!spec.startsWith('node:')) {
        const name = spec.startsWith('@')
          ? spec.split('/').slice(0, 2).join('/')
          : spec.split('/')[0];
        if (!packages.has(name)) packages.set(name, file.slice(SRC.length + 1));
      }
    }
  }
  return packages;
}

describe('@curvenote/scms-core/server', () => {
  test('reaches no React, UI or other heavy package', () => {
    const reached = packagesReachedFrom(resolve(SRC, 'server.ts'));
    const disallowed = [...reached].filter(([name]) => !ALLOWED.has(name));
    expect(disallowed).toEqual([]);
  });

  test('the main entry does reach React (so the check above can fail)', () => {
    expect(packagesReachedFrom(resolve(SRC, 'index.ts')).has('react')).toBe(true);
  });
});
