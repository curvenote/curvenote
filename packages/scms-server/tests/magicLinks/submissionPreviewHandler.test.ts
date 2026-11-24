/* eslint-disable import/no-extraneous-dependencies */
/**
 * A submission preview magic link signs a preview only for a submission on the site its data
 * names. A link whose submission is not on its site is refused (404), whenever it was created.
 *
 * The context comes from the real `withContext` (an anonymous visitor following the link, as
 * `GET /v1/magic/:linkId` gets it); the preview token in the URL the handler returns is verified
 * with the repo's own `verifyPreviewToken`. Only the config and the database are faked.
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { argsFor, caught, testConfig } from '../../src/testing/index.js';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  config: undefined as any,
  sites: new Map<string, Record<string, any>>(),
  submissions: new Map<string, Record<string, any>>(),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => db.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({ get: () => undefined })),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    site: {
      findUnique: vi.fn(async ({ where }: { where: Row }) =>
        where?.name ? (db.sites.get(where.name) ?? null) : null,
      ),
    },
    submission: {
      // Answers by every field of `where` it is given (id, and site_id if the caller asks)
      findUnique: vi.fn(async ({ where }: { where: Row }) => match(where)),
      findFirst: vi.fn(async ({ where }: { where: Row }) => match(where)),
    },
  })),
}));

function match(where: Row | undefined) {
  if (!where || Object.keys(where).length === 0) return null;
  const row = [...db.submissions.values()].find((s) =>
    Object.entries(where).every(([key, value]) => s[key] === value),
  );
  return row ? structuredClone(row) : null;
}

import { withContext } from '../../src/backend/context.server.js';
import { submissionPreviewHandler } from '../../src/backend/services/magic-links/handlers/submission-preview.server.js';
import { verifyPreviewToken } from '../../src/backend/sign.previews.server.js';

const RENDER = 'https://render.test';
const SITE_A = { id: 'site-a-id', name: 'site-a' };
const SITE_B = { id: 'site-b-id', name: 'site-b' };

function addSite(site: Row) {
  db.sites.set(site.name, {
    ...site,
    title: site.name,
    private: false,
    metadata: {},
    submissionKinds: [],
    collections: [],
    domains: [],
    tags: [],
  });
}

function addSubmission(id: string, site: Row) {
  db.submissions.set(id, {
    id,
    site_id: site.id,
    versions: [{ id: `${id}-v1`, status: 'PENDING', date_created: '2026-11-13T00:00:00.000Z' }],
  });
}

function link(submissionId: string, siteName: string) {
  return {
    id: 'link-1',
    type: 'submission_preview',
    data: { submissionId, siteName },
  } as any;
}

async function follow(submissionId: string, siteName: string) {
  const ctx = await withContext(
    argsFor('GET', '/v1/magic/link-1', { params: { linkId: 'link-1' } }),
  );
  return () => submissionPreviewHandler.handle(link(submissionId, siteName), ctx as any);
}

beforeEach(() => {
  db.config = testConfig({ api: { handshakeRouteGuard: 'enforce' } });
  db.config.app = { renderServiceUrl: RENDER };
  db.sites.clear();
  db.submissions.clear();
  addSite(SITE_A);
  addSite(SITE_B);
  addSubmission('sub-a', SITE_A);
  addSubmission('sub-b', SITE_B);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('submission_preview magic link handler', () => {
  test('a link for a submission on its own site gives a preview URL signed for that submission', async () => {
    const url = new URL(await (await follow('sub-a', 'site-a'))());
    expect(url.origin + url.pathname).toBe(`${RENDER}/previews/sub-a-v1`);
    const claims = verifyPreviewToken(
      url.searchParams.get('preview')!,
      db.config.api.previewIssuer,
      db.config.api.previewSigningSecret,
    );
    expect(claims).toMatchObject({ scope: 'submission', scopeId: 'sub-a' });
  });

  test("a link whose submission is on another site is refused (404) and signs nothing (site-a's link naming site-b's submission)", async () => {
    const err = await caught(await follow('sub-b', 'site-a'));
    expect(err).toBeInstanceOf(Response);
    expect((err as Response).status).toBe(404);
  });

  test("and the other way round (site-b's link naming site-a's submission)", async () => {
    const err = await caught(await follow('sub-a', 'site-b'));
    expect(err).toBeInstanceOf(Response);
    expect((err as Response).status).toBe(404);
  });

  test('a link for a submission that does not exist is 404', async () => {
    const err = await caught(await follow('sub-missing', 'site-a'));
    expect((err as Response).status).toBe(404);
  });
});
