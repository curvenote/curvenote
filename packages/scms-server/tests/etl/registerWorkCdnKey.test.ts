/* eslint-disable import/no-extraneous-dependencies */
/**
 * The ETL path also attaches a `cdn_key`: `POST /v1/etl/register-work` puts the request's key on
 * a work version. Its keys are paths under the ETL pipeline's article folders
 * (`Imported_Folder/May_2024/10.1101/2024.05.01.123456`, `…/_updated_versions/<time>`), not
 * UUIDs, so the UUID rule does not apply here; the access rule does: the key must be one nothing
 * uses yet, or one the ETL user may update every work and router of.
 *
 * The ETL authorization (`authorizeEtlSite`, a site admin or system admin) is mocked; the database
 * is a small in-memory fake.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';
import { caught } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  workVersions: [] as Row[],
  workUsers: [] as Row[],
  routers: [] as Row[],
  transactions: 0,
  systemRole: 'USER' as string,
  /** The work the ETL user owns with the request's DOI (`findOwnedWorkIdByDoi`), if any. */
  ownedWorkId: null as string | null,
  rawQueries: [] as unknown[][],
}));

function matches(row: Row, where: Row | undefined) {
  if (!where) return false;
  return Object.keys(where).every((key) => row[key] === where[key]);
}

vi.mock('../../src/backend/etl/auth.server.js', () => ({
  authorizeEtlSite: vi.fn(async () => ({
    auth: { userId: 'etl-admin', systemRole: db.systemRole },
    site: { id: 'site-1', name: 'preprints' },
  })),
  verifyEtlBearerUserId: vi.fn(async () => 'etl-admin'),
}));
vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => ({
    api: {
      knownBucketInfoMap: {
        staging: { uri: 'staging' },
        hashstore: { uri: 'hashstore' },
        tmp: { uri: 'tmp', cdn: 'https://tmp.scms.test/' },
        cdn: { uri: 'cdn', cdn: 'https://cdn.scms.test/' },
        prv: { uri: 'prv', cdn: 'https://prv.scms.test/' },
        pub: { uri: 'pub', cdn: 'https://pub.scms.test/' },
      },
      // The pipeline's extract containers: storage SCMS doesn't write to
      etl: { allowedCdns: ['https://extract.storage.test/preprints'] },
    },
  })),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    work: { findFirst: vi.fn(async () => (db.ownedWorkId ? { id: db.ownedWorkId } : null)) },
    submissionVersion: { findFirst: vi.fn(async () => null) },
    workVersion: {
      findFirst: vi.fn(
        async ({ where }: { where: Row }) => db.workVersions.find((r) => matches(r, where)) ?? null,
      ),
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.workVersions.filter((r) => matches(r, where)),
      ),
    },
    workUser: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.workUsers.filter((r) => matches(r, where)),
      ),
    },
    dnsRouter: {
      findMany: vi.fn(async ({ where }: { where: Row }) =>
        db.routers.filter((r) => matches(r, where)),
      ),
    },
    // The overlap lookup: the fake returns every row of the table (a superset of what the SQL
    // selects) and the rule decides which of them overlap the key
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.rawQueries.push(values);
      const sql = strings.join('?');
      if (sql.includes('"DnsRouter"')) return db.routers.map((r) => ({ ...r }));
      if (sql.includes('"WorkVersion"')) return db.workVersions.map((r) => ({ ...r }));
      throw new Error(`unexpected query: ${sql}`);
    }),
    $transaction: vi.fn(async () => {
      db.transactions += 1;
    }),
  })),
}));

import { etlRegisterWork } from '../../src/backend/etl/register-work.server.js';

const ARTICLE = 'Imported_Folder/May_2024/10.1101/2024.05.01.123456';
const CDN = 'https://prv.scms.test/';

function input(cdn_key: string, extra: Record<string, unknown> = {}) {
  return {
    site: 'preprints',
    doi: '10.1101/2024.05.01.123456',
    title: 'A preprint',
    cdn: CDN,
    cdn_key,
    ...extra,
  };
}

async function register(
  cdnKey: string,
  extra: Record<string, unknown> = {},
): Promise<string | number> {
  let result: { status: string } | undefined;
  const thrown = await caught(async () => {
    result = await etlRegisterWork(
      new Request('https://scms.test/v1/etl/register-work'),
      input(cdnKey, extra),
    );
  });
  if (thrown instanceof Response) return thrown.status;
  if (thrown) throw thrown;
  return result!.status;
}

beforeEach(() => {
  db.workVersions.length = 0;
  db.workUsers.length = 0;
  db.routers.length = 0;
  db.transactions = 0;
  db.systemRole = SystemRole.USER;
  db.ownedWorkId = null;
  db.rawQueries.length = 0;
  // Another user's work already uses this key
  db.workVersions.push({
    id: 'wv-other',
    work_id: 'work-other',
    cdn: CDN,
    cdn_key: `${ARTICLE}-other`,
  });
  db.workUsers.push({
    id: 'wu-1',
    user_id: 'someone',
    work_id: 'work-other',
    role: WorkRole.OWNER,
  });
});

describe('ETL attaches a cdn_key only when the ETL user could commit to it', () => {
  test('ETL still works: a fresh article-folder key (not a UUID) is registered', async () => {
    expect(await register(ARTICLE)).toBe('created');
    expect(await register(`${ARTICLE}/_updated_versions/2026-06-10T12-00-00Z`)).toBe('created');
    expect(db.transactions).toBe(2);
  });

  test("a key another user's work uses is refused (403), nothing written", async () => {
    expect(await register(`${ARTICLE}-other`)).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test("a key another user's router uses is refused (403), nothing written", async () => {
    db.routers.push({ id: 'r-1', cdn: CDN, cdn_key: ARTICLE, created_by_id: 'someone' });
    expect(await register(ARTICLE)).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test('a key the ETL user’s own work uses is registered (a new version of it)', async () => {
    db.workVersions.push({ id: 'wv-mine', work_id: 'work-mine', cdn: CDN, cdn_key: ARTICLE });
    db.workUsers.push({
      id: 'wu-2',
      user_id: 'etl-admin',
      work_id: 'work-mine',
      role: WorkRole.OWNER,
    });
    expect(await register(ARTICLE)).toBe('created');
  });

  test('a system admin registers any key (today’s access)', async () => {
    db.systemRole = SystemRole.ADMIN;
    expect(await register(`${ARTICLE}-other`)).toBe('created');
  });
});

/**
 * Any site admin can call the ETL path, so the key is checked by folder, not only for an exact
 * match. The ETL key must be a legacy article-folder path (two or more folders, none empty, `.`
 * or `..`, the first not a UUID, `sub` or `static`), on one of the deployment's CDN buckets, and
 * it may not contain, equal or sit under any existing work version's or router's key (by folder,
 * whatever the case or dots) unless every work using that key is one the ETL user may update. A
 * key that would contain another key is taken only when every version under it belongs to the
 * work this registration adds a version to.
 */
describe('the ETL key is a legacy folder that overlaps no one else’s key', () => {
  const VICTIM = '0190c3a4-0000-7000-8000-00000000000a';
  const SUB_ID = '0190c3a4-0000-7000-8000-000000000001';
  const UPDATED = `${ARTICLE}/_updated_versions/2026-06-10T12-00-00Z`;

  beforeEach(() => {
    // A CLI-made work with a UUID key, owned by someone else
    db.workVersions.push({ id: 'wv-victim', work_id: 'work-victim', cdn: CDN, cdn_key: VICTIM });
    db.workUsers.push({ id: 'wu-v', user_id: 'victim', work_id: 'work-victim', role: 'OWNER' });
  });

  function ownArticle(cdnKey = ARTICLE, workId = 'work-mine') {
    db.workVersions.push({
      id: `wv-${workId}-${cdnKey}`,
      work_id: workId,
      cdn: CDN,
      cdn_key: cdnKey,
    });
    if (!db.workUsers.some((u) => u.work_id === workId)) {
      db.workUsers.push({
        id: `wu-${workId}`,
        user_id: 'etl-admin',
        work_id: workId,
        role: WorkRole.OWNER,
      });
    }
  }

  const uuidFirst = [`${VICTIM}/files`, `${VICTIM}.files`, `${VICTIM.toUpperCase()}/files`, VICTIM];
  for (const key of uuidFirst) {
    test(`${JSON.stringify(key)} (first folder a UUID) is refused (400), nothing written`, async () => {
      expect(await register(key)).toBe(400);
      db.systemRole = SystemRole.ADMIN;
      expect(await register(key)).toBe(400);
      expect(db.transactions).toBe(0);
    });
  }

  const reserved = [
    'sub',
    `sub/${SUB_ID}`,
    `sub.${SUB_ID}`,
    `SUB/${SUB_ID}/x`,
    'static',
    'static/site',
    'static/site/preprints',
    'Static/site/preprints/x',
  ];
  for (const key of reserved) {
    test(`${JSON.stringify(key)} (under sub/ or static/) is refused (400), nothing written`, async () => {
      expect(await register(key)).toBe(400);
      expect(db.transactions).toBe(0);
    });
  }

  const singleFolder = ['Imported_Folder', 'a', '0'];
  for (const key of singleFolder) {
    test(`single folder ${JSON.stringify(key)} is refused (400), nothing written`, async () => {
      expect(await register(key)).toBe(400);
      expect(db.transactions).toBe(0);
    });
  }

  const malformed = [
    'a//b',
    'a/./b',
    'a/../b',
    'a/b/..',
    'a..b',
    '/a/b',
    'a/b/',
    'a/b.',
    'a/b\u0000',
    'a/b\nc',
    'a/%2e%2e/b',
    'a/b%2fc',
    'a\\b/c',
  ];
  for (const key of malformed) {
    test(`${JSON.stringify(key)} (empty, dot or unsafe folder, or an edge slash) is refused (400)`, async () => {
      expect(await register(key)).toBe(400);
      expect(db.transactions).toBe(0);
    });
  }

  test('a cdn that is not one of the deployment’s CDN buckets is refused (400)', async () => {
    expect(await register(ARTICLE, { cdn: 'https://evil.test/' })).toBe(400);
    expect(await register(ARTICLE, { cdn: 'https://prv.scms.test.evil.test/' })).toBe(400);
    expect(await register(ARTICLE, { cdn: 'not a url' })).toBe(400);
    expect(db.transactions).toBe(0);
    expect(await register(ARTICLE, { cdn: 'https://prv.scms.test' })).toBe('created');
    expect(await register(ARTICLE, { cdn: 'https://pub.scms.test/' })).toBe('created');
  });

  test("a prefix of another user's work's key is refused (403): signing it would cover that work", async () => {
    for (const key of [
      'Imported_Folder/May_2024',
      'imported_folder/may_2024',
      'Imported_Folder.May_2024',
      'Imported_Folder/May_2024/10.1101',
      'Imported_Folder/May_2024/10',
    ]) {
      expect(await register(key), key).toBe(403);
    }
    expect(db.transactions).toBe(0);
  });

  test("a key under another user's work's key is refused (403)", async () => {
    for (const key of [
      `${ARTICLE}-other/files`,
      `${ARTICLE}-other.files`,
      `${ARTICLE.toLowerCase()}-other/_updated_versions/x`,
    ]) {
      expect(await register(key), key).toBe(403);
    }
    expect(db.transactions).toBe(0);
  });

  test("another user's work's key in another case or with dots for folders is the same key (403)", async () => {
    expect(await register(`${ARTICLE.toUpperCase()}-OTHER`)).toBe(403);
    expect(await register(`${ARTICLE.replace(/\//g, '.')}-other`)).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test('a key that contains, equals or sits under a router’s key is refused (403), even its creator’s', async () => {
    db.routers.push({ id: 'r-1', cdn: CDN, cdn_key: 'Sites/routed/x', created_by_id: 'etl-admin' });
    expect(await register('Sites/routed')).toBe(403);
    expect(await register('Sites/routed/x/y')).toBe(403);
    db.routers.push({ id: 'r-2', cdn: CDN, cdn_key: 'Sites/theirs/x', created_by_id: 'someone' });
    expect(await register('Sites/theirs/x')).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test('siblings by name are not overlaps: a key is compared by whole folders', async () => {
    // `…123456` is not a prefix of `…123456-other`, and `…12345` is not one of `…123456`
    expect(await register(ARTICLE)).toBe('created');
    expect(await register('Imported_Folder/May_2024/10.1101/2024.05.01.12345')).toBe('created');
  });

  test('the overlap lookup asks the database for the key as folders, lower-cased, with a trailing slash', async () => {
    await register('Imported_Folder/May_2024/10.1101/2024.05.01.555');
    expect(db.rawQueries.flat()).toContain('imported_folder/may_2024/10/1101/2024/05/01/555/');
  });

  test('ETL still works: a real-shaped first registration of a new article', async () => {
    const real = {
      collection: 'articles',
      kind: 'article',
      version_tag: 'v1',
      source: 'myst',
      contains: ['myst'],
      description: 'An abstract',
      authors: ['A. Author'],
      date: '2024-05-01',
      myst_metadata: { thumbnail: '/thumbnails/fig1.png' },
      submission_metadata: { venue: 'preprints' },
    };
    expect(await register(ARTICLE, real)).toBe('created');
    expect(await register('Imported_Folder/December_2019/' + VICTIM, real)).toBe('created');
    expect(db.transactions).toBe(2);
  });

  test('ETL still works: re-registering an article already registered is skipped (200)', async () => {
    ownArticle();
    db.ownedWorkId = 'work-mine';
    expect(await register(ARTICLE, { version_tag: 'v1' })).toBe('skipped');
    expect(db.transactions).toBe(0);
  });

  test('ETL still works: an updated version under the article’s own key is registered (nested, same work)', async () => {
    ownArticle();
    db.ownedWorkId = 'work-mine';
    expect(
      await register(UPDATED, {
        version_tag: 'v2',
        allow_retagging: true,
        article_cdn_prefix: ARTICLE,
      }),
    ).toBe('created');
    expect(db.transactions).toBe(1);
  });

  test('a key under another of the ETL user’s own works is registered (every work using the parent is theirs)', async () => {
    ownArticle(ARTICLE, 'work-mine');
    ownArticle(`${ARTICLE}/_updated_versions/2025-01-01T00-00-00Z`, 'work-mine');
    db.ownedWorkId = 'work-mine-2';
    expect(await register(UPDATED)).toBe('created');
  });

  test("an updated version is refused (403) when the article's key is also another user's work's", async () => {
    ownArticle();
    db.workVersions.push({ id: 'wv-shared', work_id: 'work-other', cdn: CDN, cdn_key: ARTICLE });
    db.ownedWorkId = 'work-mine';
    expect(await register(UPDATED)).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test('swap-back: the article’s key is registered for the work whose updated version sits under it', async () => {
    ownArticle(UPDATED, 'work-mine');
    db.ownedWorkId = 'work-mine';
    expect(await register(ARTICLE)).toBe('created');
  });

  test('a key that would contain another work’s version is refused (403), even when the ETL user owns it', async () => {
    ownArticle(UPDATED, 'work-mine');
    db.ownedWorkId = 'work-mine-2';
    expect(await register(ARTICLE)).toBe(403);
    db.ownedWorkId = null;
    expect(await register(ARTICLE)).toBe(403);
    expect(db.transactions).toBe(0);
  });

  test("a system admin may reuse or nest under any work's legacy key, but never contain another work's", async () => {
    db.systemRole = SystemRole.ADMIN;
    expect(await register(`${ARTICLE}-other/files`)).toBe('created');
    expect(await register('Imported_Folder/May_2024')).toBe(403);
  });
});

/**
 * The pipeline registers articles that already sit in its own extract storage,
 * so its `cdn` is never one of the deployment's buckets. `api.etl.allowedCdns` names those
 * roots; every check on the key still runs for them.
 */
describe('api.etl.allowedCdns: external storage roots the ETL may register on', () => {
  const EXTRACT = 'https://extract.storage.test/preprints';

  test('an allowlisted cdn is registered, with and without a trailing slash', async () => {
    expect(await register(ARTICLE, { cdn: EXTRACT })).toBe('created');
    expect(await register(`${ARTICLE}-2`, { cdn: `${EXTRACT}/` })).toBe('created');
    expect(db.transactions).toBe(2);
  });

  test('a cdn neither allowlisted nor a CDN bucket is still refused (400), nothing written', async () => {
    for (const cdn of [
      'https://extract.storage.test/other',
      `${EXTRACT}-other`,
      `${EXTRACT}/sub`,
      'https://extract.storage.test/',
    ]) {
      expect(await register(ARTICLE, { cdn }), cdn).toBe(400);
    }
    expect(db.transactions).toBe(0);
  });

  test('a CDN bucket is still registered as before', async () => {
    expect(await register(ARTICLE, { cdn: 'https://prv.scms.test/' })).toBe('created');
    expect(await register(`${ARTICLE}-2`, { cdn: 'https://pub.scms.test' })).toBe('created');
  });

  test("on an allowlisted cdn, a key overlapping another user's work is still refused (403)", async () => {
    for (const key of [`${ARTICLE}-other`, `${ARTICLE}-other/files`, 'Imported_Folder/May_2024']) {
      expect(await register(key, { cdn: EXTRACT }), key).toBe(403);
    }
    expect(db.transactions).toBe(0);
  });

  test('on an allowlisted cdn, a key that is not a legacy folder is still refused (400)', async () => {
    const victim = '0190c3a4-0000-7000-8000-00000000000a';
    for (const key of [`${victim}/files`, 'sub/x', 'static/site', 'Imported_Folder', 'a/../b']) {
      expect(await register(key, { cdn: EXTRACT }), key).toBe(400);
    }
    expect(db.transactions).toBe(0);
  });
});
