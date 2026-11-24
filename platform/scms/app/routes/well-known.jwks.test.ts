/* eslint-disable import/no-extraneous-dependencies */
/**
 * `GET /.well-known/jwks.json` is a one-line route over `jwksResponse` (whose rules are
 * tested in packages/scms-server/tests/machine-tokens/jwks.test.ts). These tests prove
 * the wiring only.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const CONFIG = { api: { machineTokens: { publishJwks: true } } };
const answer = new Response('{"keys":[]}', { status: 200 });
const jwksResponse = vi.fn(async () => answer);

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  getConfig: vi.fn(async () => CONFIG),
  jwksResponse,
}));

const route = await import('./well-known.jwks');

describe('/.well-known/jwks.json', () => {
  it('the loader returns jwksResponse(request, config)', async () => {
    const request = new Request('https://scms.test/.well-known/jwks.json');
    const response = await route.loader({ request, params: {}, context: {} } as never);
    expect(response).toBe(answer);
    expect(jwksResponse).toHaveBeenCalledWith(request, CONFIG);
  });

  it('exports a loader only', () => {
    expect(Object.keys(route).sort()).toEqual(['loader']);
  });

  it('the route is registered at .well-known/jwks.json', () => {
    const routes = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '../routes.ts'),
      'utf8',
    );
    expect(routes).toContain("route('.well-known/jwks.json', 'routes/well-known.jwks.tsx')");
    // Before the landing layout's catch-all, so the catch-all does not answer it
    const at = routes.indexOf("'.well-known/jwks.json'");
    const splat = routes.indexOf("'*'");
    expect(at).toBeGreaterThan(-1);
    if (splat > -1) expect(at).toBeLessThan(splat);
  });
});
