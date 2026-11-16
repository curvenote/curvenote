// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import {
  createUserWithoutSiteRoles,
  expectStatus,
  expectSuccess,
  getToken,
  users,
} from './helpers';

describe('sites.submissions.access', () => {
  test('public site - no anon access', async () => {
    await expectStatus(401, 'sites/science/access');
  });
  test('public site - any user has access', async () => {
    await expectSuccess('sites/science/access', {
      headers: {
        Authorization: `Bearer ${await getToken(users.steve)}`,
      },
    });
  });
  test('private site - no anon access', async () => {
    await expectStatus(401, 'sites/private/access');
  });
  // The endpoint reports a signed-in user's access rather than refusing them.
  test('private site - a user with no role on it can neither read nor submit', async () => {
    const outsider = await createUserWithoutSiteRoles();
    const resp = await expectStatus(200, 'sites/private/access', {
      headers: {
        Authorization: `Bearer ${await getToken(outsider)}`,
      },
    });
    expect(await resp.json()).toEqual({ read: false, submit: false });
  });
  test('private site - user has access via team', async () => {
    await expectStatus(200, 'sites/private/access', {
      headers: {
        Authorization: `Bearer ${await getToken(users.support)}`,
      },
    });
  });
});
