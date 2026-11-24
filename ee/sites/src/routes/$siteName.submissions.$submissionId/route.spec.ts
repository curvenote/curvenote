// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Every intent of the submission detail action acts only on the submission in the URL, on the
 * site in the URL. A submission of another site is not found (404), and so is a form
 * `submission_id` or `site_id` that names another submission or site. The helpers are
 * mocked: these tests prove the route refuses before calling any of them, and still calls them
 * when the ids match. What each helper checks of its own (slugs of this submission, collections
 * of this site) is in actionHelpers.server.spec.ts.
 */

const SITE_ID = '0198a1b2-0000-7000-8000-0000000000a0';
const OTHER_SITE_ID = '0198a1b2-0000-7000-8000-0000000000b0';
const SUB = '0198a1b2-0000-7000-8000-0000000000a1';
const OTHER_SUB = '0198a1b2-0000-7000-8000-0000000000b1';

const h = vi.hoisted(() => ({
  submissionFindFirst: vi.fn(),
  helpers: {
    actionAddSlug: vi.fn(async () => ({ ok: 'slug-add' })),
    actionDeleteSlug: vi.fn(async () => ({ ok: 'slug-remove' })),
    actionSetPrimarySlug: vi.fn(async () => ({ ok: 'slug-set-primary' })),
    actionSetKind: vi.fn(async () => ({ ok: 'set-kind' })),
    actionSetCollection: vi.fn(async () => ({ ok: 'set-collection' })),
    actionUpdateDatePublished: vi.fn(async () => ({ ok: 'set-date-published' })),
  },
  tags: {
    actionAssignTag: vi.fn(async () => ({ ok: 'tag-assign' })),
    actionRemoveTag: vi.fn(async () => ({ ok: 'tag-remove' })),
  },
  doi: { actionRegisterDoi: vi.fn(async () => ({ ok: 'register-doi' })) },
  magic: {
    actionCreateMagicLink: vi.fn(async () => ({ ok: 'magic-link-create' })),
    actionRevokeMagicLink: vi.fn(async () => ({ ok: 'magic-link-revoke' })),
    actionReactivateMagicLink: vi.fn(async () => ({ ok: 'magic-link-reactivate' })),
    actionDeleteMagicLink: vi.fn(async () => ({ ok: 'magic-link-delete' })),
  },
}));

vi.mock('@curvenote/scms-server', () => ({
  withAppSiteContext: vi.fn(async () => ({
    site: { id: SITE_ID, name: 'site-a' },
    user: { id: 'user-1' },
    trackEvent: vi.fn(),
    analytics: { flush: vi.fn() },
  })),
  userHasScope: vi.fn(() => true),
  assertUserDefined: vi.fn(),
}));
// The page's own query, answered by the fake submission lookup
vi.mock('./db.server.js', () => ({
  dbSubmissionIsOnSite: async (siteId: string, submissionId: string) =>
    !!(await h.submissionFindFirst({
      where: { id: submissionId, site_id: siteId },
      select: { id: true },
    })),
}));
vi.mock('./actionHelpers.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  ...h.helpers,
}));
vi.mock('./tags.server.js', () => h.tags);
vi.mock('./doi.server.js', () => h.doi);
vi.mock('./magicLinks.server.js', () => h.magic);
vi.mock('./loader.server.js', () => ({ loadSubmissionDetailPage: vi.fn() }));

import { action } from './route.js';
import { SUBMISSION_DETAIL_FORM_ACTIONS } from './SubmissionDetails.utils.js';

const FORM_ACTIONS = [
  'slug-remove',
  'slug-add',
  'slug-set-primary',
  'set-kind',
  'set-collection',
  'set-date-published',
  'tag-assign',
  'tag-remove',
  'magic-link-create',
  'magic-link-revoke',
  'magic-link-reactivate',
  'magic-link-delete',
  SUBMISSION_DETAIL_FORM_ACTIONS.registerDoi,
];

function allHelpers() {
  return [
    ...Object.values(h.helpers),
    ...Object.values(h.tags),
    ...Object.values(h.doi),
    ...Object.values(h.magic),
  ];
}

function post(submissionId: string, fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return action({
    request: new Request(`http://localhost/app/sites/site-a/submissions/${submissionId}?index`, {
      method: 'POST',
      body: formData,
    }),
    params: { siteName: 'site-a', submissionId },
  } as never);
}

function statusOf(result: unknown) {
  return (result as { init?: { status?: number } })?.init?.status ?? 200;
}

describe('submission detail action is bound to the URL', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Only SUB is on site-a
    h.submissionFindFirst.mockImplementation(
      async ({ where }: { where: Record<string, unknown> }) =>
        where.id === SUB && where.site_id === SITE_ID ? { id: SUB } : null,
    );
  });

  it('a submission of another site is not found, for every formAction, and no helper runs', async () => {
    for (const formAction of FORM_ACTIONS) {
      const result = await post(OTHER_SUB, { formAction, submission_id: OTHER_SUB });
      expect(statusOf(result), formAction).toBe(404);
    }
    for (const fn of allHelpers()) expect(fn).not.toHaveBeenCalled();
  });

  it('a form submission_id that differs from the URL is not found, for every formAction', async () => {
    for (const formAction of FORM_ACTIONS) {
      const result = await post(SUB, { formAction, submission_id: OTHER_SUB });
      expect(statusOf(result), formAction).toBe(404);
    }
    for (const fn of allHelpers()) expect(fn).not.toHaveBeenCalled();
  });

  it('a form site_id that differs from the URL site is not found, for every formAction', async () => {
    for (const formAction of FORM_ACTIONS) {
      const result = await post(SUB, { formAction, site_id: OTHER_SITE_ID });
      expect(statusOf(result), formAction).toBe(404);
    }
    for (const fn of allHelpers()) expect(fn).not.toHaveBeenCalled();
  });

  it("site staff on their own site's submission still reach every helper", async () => {
    for (const formAction of FORM_ACTIONS) {
      const result = await post(SUB, { formAction, submission_id: SUB, site_id: SITE_ID });
      expect(statusOf(result), formAction).toBe(200);
    }
    for (const fn of allHelpers()) expect(fn).toHaveBeenCalledOnce();
  });

  it('looks the submission up by the URL id on the URL site', async () => {
    await post(SUB, { formAction: 'set-collection', submission_id: SUB });
    expect(h.submissionFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: SUB, site_id: SITE_ID } }),
    );
  });
});
