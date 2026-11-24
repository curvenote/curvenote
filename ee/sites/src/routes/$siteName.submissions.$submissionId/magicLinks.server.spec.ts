// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteContext } from '@curvenote/scms-server';
import {
  createMagicLink,
  deleteMagicLink,
  getMagicLink,
  reactivateMagicLink,
  revokeMagicLink,
} from '@curvenote/scms-server';
import {
  actionCreateMagicLink,
  actionDeleteMagicLink,
  actionReactivateMagicLink,
  actionRevokeMagicLink,
} from './magicLinks.server.js';

/**
 * The submission detail page's magic-link actions act only on a submission of the site in the URL.
 * The submission id comes from the URL (`:submissionId`). A submission that is not on the site is
 * not found (404), and nothing is created, revoked, reactivated or deleted.
 */

vi.mock('@curvenote/scms-server', () => ({
  createMagicLink: vi.fn(),
  revokeMagicLink: vi.fn(),
  reactivateMagicLink: vi.fn(),
  deleteMagicLink: vi.fn(),
  getMagicLink: vi.fn(),
}));

// The page's own query, answered by the fake Prisma below
vi.mock('./db.server.js', () => ({
  dbSubmissionIsOnSite: async (siteId: string, submissionId: string) =>
    !!(await prisma.submission.findFirst({ where: { id: submissionId, site_id: siteId } })),
}));

type Row = Record<string, any>;
type Result = { data: Row; init?: { status: number } };

const SITE_A = { id: 'site-a-id', name: 'site-a' };
const SITE_B = { id: 'site-b-id', name: 'site-b' };
const LINK_ID = '0198a1b2-0000-7000-8000-00000000000a';

/** Submissions by id; the fake answers a `where` by every field it is given. */
const submissions: Row[] = [
  { id: 'sub-a', site_id: SITE_A.id },
  { id: 'sub-b', site_id: SITE_B.id },
];

function match(where: Row | undefined) {
  if (!where || Object.keys(where).length === 0) return null;
  return (
    submissions.find((s) => Object.entries(where).every(([key, value]) => s[key] === value)) ?? null
  );
}

const prisma = {
  submission: {
    findFirst: vi.fn(async ({ where }: { where: Row }) => match(where)),
    findUnique: vi.fn(async ({ where }: { where: Row }) => match(where)),
  },
};

function ctxFor(site: Row) {
  return {
    site,
    user: { id: 'staff-1' },
    trackEvent: vi.fn(),
  } as unknown as SiteContext;
}

function argsFor(site: Row, submissionId: string) {
  return { params: { siteName: site.name, submissionId } } as never;
}

function form(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createMagicLink).mockImplementation(
    async (params: Row) => ({ id: LINK_ID, type: params.type, expiry: null }) as never,
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('creating a magic link', () => {
  it("creates a link for a submission of the site in the URL, naming that site's name", async () => {
    const result = (await actionCreateMagicLink(
      ctxFor(SITE_A),
      argsFor(SITE_A, 'sub-a'),
      form({ name: 'reviewer' }),
    )) as Result;

    expect(result.data).toEqual({ success: true });
    expect(createMagicLink).toHaveBeenCalledOnce();
    expect(vi.mocked(createMagicLink).mock.calls[0][0]).toMatchObject({
      type: 'submission_preview',
      data: { submissionId: 'sub-a', siteName: 'site-a' },
    });
  });

  it.each([
    ['site-a', SITE_A, 'sub-b'],
    ['site-b', SITE_B, 'sub-a'],
  ])(
    "0.4-2: %s's staff cannot create a link for another site's submission: 404, nothing created",
    async (_label, site, submissionId) => {
      const result = (await actionCreateMagicLink(
        ctxFor(site),
        argsFor(site, submissionId),
        form({ name: 'x' }),
      )) as Result;

      expect(result.init?.status).toBe(404);
      expect(createMagicLink).not.toHaveBeenCalled();
    },
  );

  it('a submission that does not exist is 404, nothing created', async () => {
    const result = (await actionCreateMagicLink(
      ctxFor(SITE_A),
      argsFor(SITE_A, 'sub-missing'),
      form({}),
    )) as Result;

    expect(result.init?.status).toBe(404);
    expect(createMagicLink).not.toHaveBeenCalled();
  });
});

describe.each([
  ['revoke', actionRevokeMagicLink, revokeMagicLink],
  ['reactivate', actionReactivateMagicLink, reactivateMagicLink],
  ['delete', actionDeleteMagicLink, deleteMagicLink],
] as const)('%s a magic link', (_label, action, effect) => {
  it('acts on a link of a submission of the site in the URL', async () => {
    vi.mocked(getMagicLink).mockResolvedValue({
      id: LINK_ID,
      type: 'submission_preview',
      data: { submissionId: 'sub-a', siteName: 'site-a' },
    } as never);

    const result = (await action(
      ctxFor(SITE_A),
      argsFor(SITE_A, 'sub-a'),
      form({ linkId: LINK_ID }),
    )) as Result;

    expect(result.data).toEqual({ success: true });
    expect(effect).toHaveBeenCalledWith(LINK_ID);
  });

  it("a link made on this site for another site's submission is not found here: 404, nothing changed", async () => {
    vi.mocked(getMagicLink).mockResolvedValue({
      id: LINK_ID,
      type: 'submission_preview',
      data: { submissionId: 'sub-b', siteName: 'site-a' },
    } as never);

    const result = (await action(
      ctxFor(SITE_A),
      argsFor(SITE_A, 'sub-b'),
      form({ linkId: LINK_ID }),
    )) as Result;

    expect(result.init?.status).toBe(404);
    expect(effect).not.toHaveBeenCalled();
  });
});
