import { describe, test, expect, beforeAll } from 'vitest';
import { expectStatus, expectSuccess, getPrivateSiteToken } from './helpers';
import privateSite from '../../../../prisma/data.test/private.json';

async function expectNotAuthorized(url: string) {
  await expectStatus(401, url);
  await expectStatus(401, url, {
    headers: {
      Authorization: 'Bearer not-a-real-token',
    },
  });
}

describe('sites.private', () => {
  describe('anonymous access', () => {
    test('get site by name', async () => expectSuccess('sites/private'));
  });
  describe('not authorized without token', () => {
    test('get site works', async () => expectNotAuthorized('sites/private/works'));
    test('get site work published version', async () =>
      expectNotAuthorized(`sites/private/works/${privateSite.works[0].id}/published`));
    test('get site collections', async () => expectNotAuthorized('sites/private/collections'));
    test('get site collection by id', async () =>
      expectNotAuthorized('sites/private/collections/articles'));
    test('get site kinds', async () => expectNotAuthorized('sites/private/kinds'));
  });
  // The guard runs before the method check, so an anonymous GET is refused before the 405.
  describe('not allowed - 401 before 405', () => {
    test('GET sites/private/submissions', async () =>
      expectStatus(401, 'sites/private/submissions'));
    test('GET sites/private/submissions/any-id', async () =>
      expectStatus(401, 'sites/private/submissions/any-id'));
  });
  describe('with authorization', () => {
    let headers: Record<string, string> = {};
    beforeAll(async () => {
      headers = {
        Authorization: `Bearer ${await getPrivateSiteToken('private')}`,
      };
    });
    test('get site by name', async () => {
      const resp = await expectSuccess(`sites/private`, { headers });
      const site = (await resp.json()) as any;

      const { name, title } = privateSite.site;
      expect(site).toMatchObject({
        name,
        title,
        private: true,
        id: expect.any(String),
        links: expect.objectContaining({
          self: expect.any(String),
          html: expect.any(String),
          works: expect.any(String),
          collections: expect.any(String),
        }),
      });
    });
    test(`sites/private/works`, async () => {
      const resp = await expectSuccess(`sites/private/works`, { headers });
      const works = (await resp.json()) as any;

      expect(works.items).toHaveLength(1);

      works.items.forEach((item: any) => {
        expect(item).toMatchObject({
          id: expect.any(String),
          version_id: expect.any(String),
          title: expect.any(String),
          date: expect.any(String),
          authors: expect.arrayContaining([{ name: expect.any(String) }]),
          canonical: expect.any(Boolean),
          cdn: expect.stringContaining('https://'),
          cdn_key: expect.any(String),
          date_created: expect.any(String),
          description: expect.any(String),
          kind: expect.objectContaining({ name: 'Original' }),
          links: expect.objectContaining({
            self: expect.stringMatching(
              `http://.*/v1/sites/private/works/${item.id}/versions/${item.version_id}`,
            ),
            site: expect.stringMatching(`http://.*/v1/sites/private`),
            thumbnail: expect.stringMatching(`http://.*/v1/`),
            config: expect.stringContaining(`${item.cdn_key}/config.json`),
          }),
        });
      });
    });
    test('sites/private/collections', async () => {
      const resp = await expectSuccess(`sites/private/collections`, { headers });
      const collections = (await resp.json()) as any;
      expect(collections.items).toEqual([
        expect.objectContaining({
          name: 'articles',
          content: expect.objectContaining({ title: 'Articles' }),
          links: expect.objectContaining({ self: expect.stringMatching(/http:\/\/.*/) }),
        }),
      ]);
    });
  });
});
