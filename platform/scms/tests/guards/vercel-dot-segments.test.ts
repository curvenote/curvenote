import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * The `vercel.json` rewrite is the only repo-controlled layer that can see a
 * raw HTTP request-target on Vercel before `new Request()` normalizes dot
 * segments away. This spec pins the `:dot` alternation to the same coverage as
 * `pathHasDotSegments` (scms-core), which guards the dev server: any path with
 * a `.`/`..` segment — raw or percent-encoded — is rewritten to the
 * `/v1/dot-segments` 400 route instead of reaching the app shell.
 *
 * Vercel compiles `source` with path-to-regexp, so the test reconstructs the
 * compiled form for the two rules (dot segment at end, dot segment mid-path)
 * from the alternation stored in the file.
 */
const vercelJsonPath = path.resolve(__dirname, '../../vercel.json');
const { rewrites } = JSON.parse(readFileSync(vercelJsonPath, 'utf-8'));
const dotSegmentRules = rewrites
  .filter((r: any) => r.destination === '/v1/dot-segments')
  .map((r: any) => r.source);

// Extract the alternation inside `:dot(...)` shared by every rule.
const dotAlternation = dotSegmentRules[0].match(/:dot\((.*)\)$/u)?.[1];

function buildRegex(source: string) {
  // Emulate path-to-regexp for `/:prefix*/<rest>` and `/:rest(.*)` tails.
  const rest = source.endsWith('/:rest(.*)') ? '(?:/.*)?' : '';
  return new RegExp(`^(?:/[^/]+(?:/[^/]+)*)?/(${dotAlternation})${rest}$`);
}

const patterns: RegExp[] = dotSegmentRules.map(buildRegex);
const matches = (p: string) => patterns.some((re) => re.test(p));

const REJECTED_PATHS = [
  '/v1/doi/%2e%2e/%2e%2e',
  '/v1/doi/%2E%2E/%2e%2e',
  '/v1/doi/%2e%2E/%2E%2e',
  '/v1/doi/.%2e/%2e./x',
  '/v1/a/../checks',
  '/v1/./ping',
  '/v1/doi/%2e',
  '/%2e',
  '/%2e%2e',
  '/.',
  '/..',
  '/anything/../',
  '/./',
];

const ALLOWED_PATHS = [
  '/',
  '/v1',
  '/v1/doi/10.1101/000000',
  '/v1/doi/10.1234/5678.901',
  '/v1/doi/..%2e/%2e..', // decode to `...`, not a dot segment
  '/v1/%2e%2e%2e',
  '/v1/.well-known/jwks.json',
  '/v1/file.txt',
  '/v1/..x/y',
  '/v1/x../y',
  '/app/anything',
  '/login',
];

describe('vercel.json dot-segment rewrite', () => {
  it('has rules rewriting to the 400 route, sharing one alternation', () => {
    expect(dotSegmentRules.length).toBeGreaterThanOrEqual(2);
    expect(dotAlternation).toBeTruthy();
    for (const source of dotSegmentRules) {
      expect(source).toContain(`:dot(${dotAlternation})`);
    }
  });

  it.each(REJECTED_PATHS)('rewrites %s', (p) => {
    expect(matches(p)).toBe(true);
  });

  it.each(ALLOWED_PATHS)('does not rewrite %s', (p) => {
    expect(matches(p)).toBe(false);
  });
});
