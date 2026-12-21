// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { SiteRole } from '@curvenote/scms-db';
import { upsellUser } from './upsellUser.js';

function user(roles: SiteRole[]) {
  return {
    display_name: 'Ada Lovelace',
    site_roles: roles.map((role) => ({ site_id: 'site-a', role })),
  };
}

describe('upsellUser', () => {
  test('uses the strongest site role, however the roles are ordered', () => {
    expect(upsellUser(user([SiteRole.MEMBER, SiteRole.ADMIN]), 'site-a').role).toBe('Site admin');
    expect(upsellUser(user([SiteRole.ADMIN, SiteRole.MEMBER]), 'site-a').role).toBe('Site admin');
    expect(upsellUser(user([SiteRole.SUBMITTER, SiteRole.MEMBER]), 'site-a').role).toBe('Member');
  });

  test('ignores automatic roles, other sites and missing names', () => {
    expect(
      upsellUser(
        {
          username: 'ada',
          site_roles: [
            { site_id: 'site-a', role: SiteRole.PUBLIC },
            { site_id: 'site-a', role: SiteRole.UNRESTRICTED },
            { site_id: 'site-b', role: SiteRole.ADMIN },
          ],
        },
        'site-a',
      ),
    ).toEqual({ name: 'ada', role: 'System administrator' });
  });
});
