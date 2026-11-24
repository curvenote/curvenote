/* eslint-disable import/no-extraneous-dependencies */
/**
 * Each helper call, as the `Need` the shadow gives `authorize`. The mapping mirrors the
 * helpers' own branches, so the shadow compares like with like.
 */
import { describe, expect, test } from 'vitest';
import { SiteRole } from '@curvenote/scms-db';
import { app, site, work } from '@curvenote/scms-core/server';
import {
  needForUserHasScope,
  needForUserHasSiteScope,
  needForUserHasWorkScope,
} from '../../src/backend/authz/legacyNeeds.server.js';
import { FIXTURE_SITES, makeUser, users } from '../../src/testing/index.js';

const science = FIXTURE_SITES.science;

describe('needForUserHasSiteScope and needForUserHasWorkScope', () => {
  test('userHasSiteScope: the scope on the site id', () => {
    expect(needForUserHasSiteScope(site.read, science.id)).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: science.id },
    });
  });

  test('userHasWorkScope with a work id: the scope on the work', () => {
    expect(needForUserHasWorkScope(work.id.read, 'work-1')).toEqual({
      scope: work.id.read,
      resource: { kind: 'work', id: 'work-1' },
    });
  });

  test('userHasWorkScope without a work id: the scope on the platform', () => {
    for (const workId of [undefined, null, '']) {
      expect(needForUserHasWorkScope(work.create, workId)).toEqual({
        scope: work.create,
        resource: { kind: 'platform' },
      });
    }
  });
});

describe('needForUserHasScope', () => {
  test('site: scope with a siteName the user has a role on: the site id', () => {
    expect(needForUserHasScope(users.siteMember(), site.read, science.name)).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: science.id },
    });
  });

  test("site: scope with a siteName the user has no role on: id '' (only all matches)", () => {
    expect(needForUserHasScope(users.siteMember(), site.read, 'elsewhere')).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: '' },
    });
    expect(needForUserHasScope(users.user(), site.read, science.name)).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: '' },
    });
    expect(needForUserHasScope(undefined, site.read, science.name)).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: '' },
    });
  });

  test('a suffixed site:read:science is inferred as site:read on the science site', () => {
    const user = makeUser({ site_roles: [{ site: science, role: SiteRole.ADMIN }] });
    expect(needForUserHasScope(user, `${site.read}:${science.name}`)).toEqual({
      scope: site.read,
      resource: { kind: 'site', id: science.id },
    });
    expect(needForUserHasScope(user, `${site.submissions.create}:${science.name}`)).toEqual({
      scope: site.submissions.create,
      resource: { kind: 'site', id: science.id },
    });
  });

  test('a suffix that names no site of the user stays the whole scope on the platform', () => {
    expect(needForUserHasScope(users.siteMember(), `${site.read}:elsewhere`)).toEqual({
      scope: `${site.read}:elsewhere`,
      resource: { kind: 'platform' },
    });
  });

  test('site:create without siteName: the platform', () => {
    expect(needForUserHasScope(users.siteAdmin(), site.create)).toEqual({
      scope: site.create,
      resource: { kind: 'platform' },
    });
  });

  test('app:* and other scopes: the platform', () => {
    expect(needForUserHasScope(users.user(), app.works.feature)).toEqual({
      scope: app.works.feature,
      resource: { kind: 'platform' },
    });
    expect(needForUserHasScope(users.user(), app.works.feature, science.name)).toEqual({
      scope: app.works.feature,
      resource: { kind: 'platform' },
    });
    expect(needForUserHasScope(null, work.list)).toEqual({
      scope: work.list,
      resource: { kind: 'platform' },
    });
  });
});
