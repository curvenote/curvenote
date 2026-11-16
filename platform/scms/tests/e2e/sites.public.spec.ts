import { describe, test, expect } from 'vitest';
import { expectStatus, expectSuccess } from './helpers';
import science from '../../../../prisma/data.test/science.json';
import newscience from '../../../../prisma/data.test/newscience.json';

const [crv, ec] = science.works;
const [articles] = science.site.collections;
const [original] = science.site.kinds;

describe('sites.public', () => {
  describe('is public - no authorization needed', () => {
    test('get sites/science', async () => expectSuccess('sites/science'));
    test('get sites/science/kinds', async () => expectSuccess('sites/science/kinds'));
    test('get sites/science/works', async () => expectSuccess('sites/science/works'));
    test('get sites/science/works/:workId/published', async () =>
      expectSuccess(`sites/science/works/${crv.id}/published`));
    test('get sites/science/works/:slug/published', async () =>
      expectSuccess(`sites/science/works/${crv.slug}/published`));
    test('get sites/science/collections', async () => expectSuccess('sites/science/collections'));
    test('get sites/science/collections/:collectionId', async () =>
      expectSuccess(`sites/science/collections/${articles.id}`));
    test('get sites/science/kinds/:kindId', async () =>
      expectSuccess(`sites/science/kinds/${original.id}`));
  });
  // The guard runs before the method check, so an anonymous GET is refused before the 405.
  describe('not allowed - 401 before 405', () => {
    test('GET sites/science/submissions', async () =>
      expectStatus(401, 'sites/science/submissions'));
    test('GET sites/science/submissions/any-id', async () =>
      expectStatus(401, 'sites/science/submissions/any-id'));
    test('GET sites/science/sign', async () => expectStatus(405, 'sites/science/sign'));
  });
  describe('public site responses', () => {
    test.each(['science', 'newscience'])('get site data by name - %s', async (siteName) => {
      const resp = await expectSuccess(`sites/${siteName}`);
      const site = (await resp.json()) as any;

      const seed = (siteName === 'science' ? science : newscience) as any;
      const { name, title, description, tagline } = seed.site;
      expect(site).toMatchObject({
        name,
        title,
        description,
        tagline,
        private: false,
        id: expect.any(String),
        links: expect.objectContaining({
          self: expect.any(String),
          html: seed.url ?? expect.any(String),
          works: expect.any(String),
          collections: expect.any(String),
        }),
      });
    });
    test(`sites/science/works`, async () => {
      const resp = await expectSuccess(`sites/science/works`);
      const works = (await resp.json()) as any;

      expect(works.items).toHaveLength(2);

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
              `http://.*/v1/sites/science/works/${item.id}/versions/${item.version_id}`,
            ),
            site: expect.stringMatching(`http://.*/v1/sites/science`),
            thumbnail: expect.stringMatching(`http://.*/v1/`),
            config: expect.stringContaining(`${item.cdn_key}/config.json`),
          }),
        });
      });
    });
    test(`sites/newscience/works`, async () => {
      const resp = await expectSuccess(`sites/newscience/works`);
      const works = (await resp.json()) as any;
      expect(works.items).toHaveLength(0);
    });
    test(`sites/science/kinds`, async () => {
      const resp = await expectSuccess(`sites/science/kinds`);
      const kinds = (await resp.json()) as any;
      expect(kinds.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            name: expect.any(String),
            date_created: expect.any(String),
          }),
        ]),
      );
      expect(kinds.links).toEqual({
        self: expect.stringMatching(/http[s]*:\/\/.*/),
        site: expect.stringMatching(/http[s]*:\/\/.*/),
        submission_cdn: expect.stringMatching(/http[s]*:\/\/.*/),
      });
    });
    test('sites/science/collections', async () => {
      const resp = await expectSuccess(`sites/science/collections`);
      const collections = (await resp.json()) as any;
      expect(collections.items).toEqual([
        expect.objectContaining({
          id: articles.id,
          name: 'articles',
          content: expect.objectContaining({ title: 'Articles' }),
          open: true,
          links: expect.objectContaining({ self: expect.stringMatching(/http:\/\/.*/) }),
        }),
      ]);
    });
  });
  describe('thumbs and social', () => {
    // The seeded works have no thumbnail on the test CDN.
    test('work thumbnail by id - 404 when the work has none', async () => {
      await expectStatus(404, `sites/science/works/${ec.id}/thumbnail`);
    });
    test('HEAD work social by id', async () => {
      await expectSuccess(`sites/science/works/${ec.id}/social`);
    });
    test('work version thumbnail - 404 when the version has none', async () => {
      await expectStatus(
        404,
        `sites/science/works/${crv.id}/versions/${crv.versions[0].id}/thumbnail`,
      );
    });
    test('HEAD work version social', async () => {
      await expectSuccess(`sites/science/works/${crv.id}/versions/${crv.versions[0].id}/social`);
    });
  });
});
