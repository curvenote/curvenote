// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, test, expect } from 'vitest';
import { apiFetch } from './helpers';
import science from '../../../../prisma/data.test/science.json';

const [articles] = science.site.collections;
const [original] = science.site.kinds;

/**
 * CORS on the v1 API. A public site's published content (PUBLIC_CORS) answers GET and OPTIONS
 * from any origin, with `*` and never credentials, so cross-origin calls stay anonymous. The
 * same endpoints on a private site, and every other endpoint, stay same-origin.
 */

const ORIGIN = 'https://widget.example.org';

const PUBLIC_CORS = [
  // A network graph widget on another website
  'sites/science',
  'sites/science/works?limit=500',
  'sites/science/collections',
  // The rest of a public site's published content
  `sites/science/collections/${articles.id}`,
  'sites/science/kinds',
  `sites/science/kinds/${original.id}`,
  'sites/science/works/CRV0001/published',
  'sites/science/doi/10.5281/zenodo.5634114',
  // Relations across public sites, which a review site's own pages read
  'relations/subjects?relation=hasReview&object_site=science',
];

/** Shortlisted endpoints on the private site, including the ones an anonymous visitor can read. */
const PRIVATE_SITE = [
  'sites/private',
  'sites/private/kinds',
  'sites/private/works',
  'sites/private/collections',
];

const SAME_ORIGIN: [method: string, path: string][] = [
  ['GET', ''],
  ['GET', 'config'],
  ['POST', 'login'],
  ['GET', 'tokens/session'],
  ['GET', 'tokens/user'],
  ['GET', 'my/user'],
  ['GET', 'my/sites'],
  ['GET', 'my/works'],
  ['GET', 'my/submissions'],
  ['GET', 'sites'],
  ['GET', 'sites/science/access'],
  ['POST', 'sites/science/sign'],
  ['POST', 'sites/science/submissions'],
  ['GET', 'works'],
  ['POST', 'works'],
  ['GET', 'jobs'],
  ['GET', 'jobs/018b9034-d660-7a20-9135-5794c1eb0bfc'],
  ['POST', 'uploads/stage'],
  ['POST', 'uploads/commit'],
  ['GET', 'checks'],
  ['GET', 'routers/example.com'],
];

function preflight(path: string, method: string, headers?: string) {
  return apiFetch(path, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': method,
      ...(headers ? { 'Access-Control-Request-Headers': headers } : {}),
    },
  });
}

function listHeader(res: Response, name: string) {
  return (res.headers.get(name) ?? '')
    .split(',')
    .map((v) => v.trim().toUpperCase())
    .filter(Boolean);
}

describe('cors', () => {
  describe('public reads answer any origin', () => {
    test.each(PUBLIC_CORS)('GET %s', async (path) => {
      const res = await apiFetch(path, { headers: { Origin: ORIGIN } });
      expect(res.status).toBe(200);
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    });

    test.each(PUBLIC_CORS)('OPTIONS %s allows GET', async (path) => {
      const res = await preflight(path, 'GET');
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
      expect(listHeader(res, 'access-control-allow-methods')).toContain('GET');
    });

    test.each(PUBLIC_CORS)('OPTIONS %s allows only reads', async (path) => {
      const res = await preflight(path, 'PATCH');
      const methods = listHeader(res, 'access-control-allow-methods');
      expect(methods.filter((m) => !['GET', 'HEAD', 'OPTIONS'].includes(m))).toEqual([]);
    });

    test('a write to the same path gets no CORS', async () => {
      const res = await apiFetch('sites/science', { method: 'PATCH', headers: { Origin: ORIGIN } });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });

    test.each(PUBLIC_CORS)('OPTIONS %s does not allow Authorization', async (path) => {
      const res = await preflight(path, 'GET', 'Authorization');
      expect(listHeader(res, 'access-control-allow-headers')).not.toContain('AUTHORIZATION');
    });

    test('errors are readable too', async () => {
      const res = await apiFetch('sites/science/kinds/not-a-kind', { headers: { Origin: ORIGIN } });
      expect(res.status).toBe(404);
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
    });
  });

  describe('private sites stay same-origin', () => {
    test.each(PRIVATE_SITE)('GET %s', async (path) => {
      const res = await apiFetch(path, { headers: { Origin: ORIGIN } });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    });

    test.each(PRIVATE_SITE)('OPTIONS %s', async (path) => {
      const res = await preflight(path, 'GET');
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  describe('everything else stays same-origin', () => {
    test.each(SAME_ORIGIN)('%s /v1/%s', async (method, path) => {
      const res = await apiFetch(path, { method, headers: { Origin: ORIGIN } });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    });

    test.each(SAME_ORIGIN)('OPTIONS for %s /v1/%s', async (method, path) => {
      const res = await preflight(path, method);
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    });
  });
});
