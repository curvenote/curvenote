/* eslint-disable import/no-extraneous-dependencies */
/**
 * The truth table of `authorize` / `decide`. Pure: no config, no database, no helpers.
 *
 * A grant holds only for exactly its scope, and only when its selector covers the resource. `all`
 * covers everything; there is no bypass, so `system:admin` is an ordinary scope.
 */
import { describe, expect, test } from 'vitest';
import {
  authorize,
  authorizeAll,
  decide,
  isSafeKey,
  isUploadPrefix,
  matches,
  underPrefix,
  type Grant,
  type Principal,
  type ResourceRef,
  type ResourceSelector,
} from '../../src/backend/authz/index.js';

function user(grants: Grant[]): Principal {
  return { kind: 'user', userId: 'u-1', grants };
}

function grant(scope: string, resource: ResourceSelector): Grant {
  return { scope, resource };
}

const SITE_A: ResourceRef = { kind: 'site', id: 'site-a' };
const SITE_B: ResourceRef = { kind: 'site', id: 'site-b' };
const PLATFORM: ResourceRef = { kind: 'platform' };

const EVERY_KIND: ResourceRef[] = [
  { kind: 'platform' },
  { kind: 'site', id: 's' },
  { kind: 'work', id: 'w' },
  { kind: 'job', id: 'j' },
  { kind: 'work_version', id: 'wv' },
  { kind: 'submission', id: 'sub' },
  { kind: 'check_run', id: 'cr' },
  { kind: 'upload', cdn: 'https://cdn.test/', key: 'w1/v1/a.pdf' },
  { kind: 'endpoint', method: 'POST', path: '/v1/loopback' },
];

describe('authorize: selectors', () => {
  test('an all grant covers every resource kind', () => {
    const p = user([grant('x:do', { kind: 'all' })]);
    const answers = EVERY_KIND.map((resource) => authorize(p, 'x:do', resource));
    expect(answers).toEqual(Array(9).fill(true));
  });

  test('a site grant covers only the same site id', () => {
    const p = user([grant('site:read', { kind: 'site', id: 'site-a' })]);
    expect(authorize(p, 'site:read', SITE_A)).toBe(true);
    expect(authorize(p, 'site:read', SITE_B)).toBe(false);
    expect(authorize(p, 'site:read', { kind: 'work', id: 'site-a' })).toBe(false);
    expect(authorize(p, 'site:read', PLATFORM)).toBe(false);
  });

  test('work, job, work_version, submission and check_run grants cover only the same kind and id', () => {
    const kinds = ['work', 'job', 'work_version', 'submission', 'check_run'] as const;
    for (const kind of kinds) {
      const p = user([grant('x:do', { kind, id: 'id-1' })]);
      expect(authorize(p, 'x:do', { kind, id: 'id-1' }), `${kind} same id`).toBe(true);
      expect(authorize(p, 'x:do', { kind, id: 'id-2' }), `${kind} other id`).toBe(false);
      expect(authorize(p, 'x:do', PLATFORM), `${kind} on platform`).toBe(false);
      for (const other of kinds.filter((k) => k !== kind)) {
        expect(authorize(p, 'x:do', { kind: other, id: 'id-1' }), `${kind} vs ${other}`).toBe(
          false,
        );
      }
      expect(authorize(p, 'x:do', { kind: 'site', id: 'id-1' }), `${kind} vs site`).toBe(false);
    }
  });

  test('the scope must match exactly', () => {
    const all = { kind: 'all' } as const;
    expect(authorize(user([grant('site:submissions', all)]), 'site:submissions:read', SITE_A)).toBe(
      false,
    );
    expect(authorize(user([grant('site:read', all)]), 'site:read:science', PLATFORM)).toBe(false);
    expect(authorize(user([grant('*', all)]), 'site:read', SITE_A)).toBe(false);
    expect(authorize(user([grant('site:*', all)]), 'site:read', SITE_A)).toBe(false);
  });

  test('an empty resource id matches no site, work or job grant', () => {
    expect(
      authorize(user([grant('site:read', { kind: 'site', id: '' })]), 'site:read', {
        kind: 'site',
        id: '',
      }),
    ).toBe(false);
    expect(
      authorize(user([grant('work:read', { kind: 'work', id: '' })]), 'work:read', {
        kind: 'work',
        id: '',
      }),
    ).toBe(false);
    expect(
      authorize(user([grant('job:read', { kind: 'job', id: '' })]), 'job:read', {
        kind: 'job',
        id: '',
      }),
    ).toBe(false);
    // Only an `all` grant reaches an empty id.
    expect(
      authorize(user([grant('site:read', { kind: 'all' })]), 'site:read', { kind: 'site', id: '' }),
    ).toBe(true);
  });
});

describe('authorize: uploads', () => {
  const CDN = 'https://cdn.test/';
  const p = user([
    grant('machine:uploads:stage', { kind: 'upload', cdn: CDN, keyPrefix: 'w1/v1/' }),
  ]);
  const upload = (key: string, cdn = CDN): ResourceRef => ({ kind: 'upload', cdn, key });

  test.each([
    ['w1/v1/a.pdf', true],
    ['w1/v1/sub/a', true],
    ['w1/v10/a', false],
    ['w1/v1', false],
    ['w1/v1/../v2/a', false],
    ['w1/v1/./a', false],
    ['w1/v1//a', false],
    ['/w1/v1/a', false],
  ])('upload: key %s under prefix w1/v1/ is %s', (key, expected) => {
    expect(authorize(p, 'machine:uploads:stage', upload(key))).toBe(expected);
  });

  test('upload: the same key on another cdn is refused', () => {
    expect(
      authorize(p, 'machine:uploads:stage', upload('w1/v1/a.pdf', 'https://other.test/')),
    ).toBe(false);
  });

  test('an upload prefix without a trailing slash, or with a dot segment, matches nothing', () => {
    for (const keyPrefix of ['w1/v1', 'w1/./v1/', 'w1/../v1/', '', '/', '/w1/v1/']) {
      const sel: ResourceSelector = { kind: 'upload', cdn: CDN, keyPrefix };
      expect(matches(sel, upload('w1/v1/a.pdf')), `prefix '${keyPrefix}'`).toBe(false);
      expect(matches(sel, upload('w1/./v1/a.pdf')), `prefix '${keyPrefix}'`).toBe(false);
    }
  });

  test('isSafeKey, isUploadPrefix and underPrefix', () => {
    expect(isSafeKey('a/b.pdf')).toBe(true);
    expect(isSafeKey('/a')).toBe(false);
    expect(isSafeKey('a//b')).toBe(false);
    expect(isSafeKey('a/./b')).toBe(false);
    expect(isSafeKey('a/../b')).toBe(false);
    expect(isSafeKey('')).toBe(false);
    expect(isUploadPrefix('w1/v1/')).toBe(true);
    expect(isUploadPrefix('w1/v1')).toBe(false);
    expect(isUploadPrefix('w1/../')).toBe(false);
    expect(underPrefix('w1/v1/a', 'w1/v1/')).toBe(true);
    expect(underPrefix('w1/v10/a', 'w1/v1/')).toBe(false);
    expect(underPrefix('w1/v1/', 'w1/v1/')).toBe(false);
  });
});

describe('authorize: endpoints', () => {
  const p = user([
    grant('machine:endpoints:invoke', { kind: 'endpoint', method: 'POST', path: '/v1/loopback' }),
  ]);
  const endpoint = (method: string, path: string): ResourceRef => ({
    kind: 'endpoint',
    method,
    path,
  });

  test('endpoint: method and exact path', () => {
    expect(authorize(p, 'machine:endpoints:invoke', endpoint('POST', '/v1/loopback'))).toBe(true);
    expect(authorize(p, 'machine:endpoints:invoke', endpoint('GET', '/v1/loopback'))).toBe(false);
    expect(authorize(p, 'machine:endpoints:invoke', endpoint('POST', '/v1/loopback/'))).toBe(false);
    expect(authorize(p, 'machine:endpoints:invoke', endpoint('POST', '/v1/Loopback'))).toBe(false);
  });
});

describe('authorize: principals', () => {
  test('no bypass: system:admin reaches only system:admin', () => {
    const admin = user([{ scope: 'system:admin', resource: { kind: 'all' }, via: 'system_role' }]);
    expect(authorize(admin, 'system:admin', PLATFORM)).toBe(true);
    expect(authorize(admin, 'site:read', SITE_A)).toBe(false);
    expect(authorize(admin, 'work:read', { kind: 'work', id: 'w' })).toBe(false);
    expect(authorize(admin, 'app:works:feature', PLATFORM)).toBe(false);
  });

  test('an anonymous principal with no grants is refused everything', () => {
    const anon: Principal = { kind: 'anonymous', grants: [] };
    for (const resource of EVERY_KIND) {
      expect(authorize(anon, 'site:read', resource)).toBe(false);
      expect(authorize(anon, 'system:admin', resource)).toBe(false);
    }
  });
});

describe('decide and authorizeAll', () => {
  test('decide explains a refusal', () => {
    const none = decide(user([]), 'site:read', SITE_A);
    expect(none.allowed).toBe(false);
    expect(none.reason).toContain('holds no site:read grant');

    const elsewhere = decide(
      user([grant('site:read', { kind: 'site', id: 'site-a' })]),
      'site:read',
      SITE_B,
    );
    expect(elsewhere.allowed).toBe(false);
    expect(elsewhere.reason).toContain('holds site:read on site site-a, not on site site-b');
  });

  test('decide returns the grant that allowed it', () => {
    const g: Grant = {
      scope: 'site:read',
      resource: { kind: 'site', id: 'site-a' },
      via: 'site_role',
    };
    const decision = decide(user([g]), 'site:read', SITE_A);
    expect(decision.allowed).toBe(true);
    expect(decision.grant).toEqual(g);
  });

  test('authorizeAll stops at the first missing need and names it', () => {
    const p = user([grant('site:read', { kind: 'site', id: 'site-a' })]);
    const needs = [
      { scope: 'site:read', resource: SITE_A },
      { scope: 'site:update', resource: SITE_A },
      { scope: 'site:read', resource: SITE_B },
    ];
    const decision = authorizeAll(p, needs);
    expect(decision.allowed).toBe(false);
    expect(decision.need).toEqual(needs[1]);

    const ok = authorizeAll(p, [needs[0]]);
    expect(ok.allowed).toBe(true);
    expect(ok.need).toBeUndefined();
    expect(ok.grant?.scope).toBe('site:read');
  });
});
