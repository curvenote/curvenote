// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  ctx: null as any,
  dbGetForm: vi.fn(),
  createDraftObject: vi.fn(),
  getDraftObject: vi.fn(),
  claimDraftObject: vi.fn(),
  updateDraftObjectField: vi.fn(),
  submitForm: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  withInsecureSiteContext: vi.fn(async () => h.ctx),
  withAppSiteContext: vi.fn(async () => h.ctx),
  dbUpsertPendingLinkedAccount: vi.fn(),
  fetchOrcidPerson: vi.fn(),
  searchOrcid: vi.fn(),
  searchOrcidById: vi.fn(),
  searchRor: vi.fn(),
  getPrismaClient: vi.fn(),
  safeObjectDataUpdate: vi.fn(),
}));

vi.mock('../$siteName.forms.$formName/db.server.js', () => ({ dbGetForm: h.dbGetForm }));
vi.mock('./db.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  createDraftObject: h.createDraftObject,
  getDraftObject: h.getDraftObject,
  claimDraftObject: h.claimDraftObject,
  updateDraftObjectField: h.updateDraftObjectField,
  getWorkIdIfOwnedByUser: vi.fn(),
}));
vi.mock('./actionHelpers.server.js', () => ({ submitForm: h.submitForm }));

import { action, loader } from './route.js';

const FORM_ID = 'form-1';
const DRAFT_ID = '0198a1b2-0000-7000-8000-0000000000d1';
const OWNER_ID = 'user-owner';
const OTHER_USER_ID = 'user-other';

function statusOf(result: unknown) {
  return (result as { init?: { status?: number } })?.init?.status ?? 200;
}

async function post(
  fields: Record<string, string>,
  { cookieDraftId, userId }: { cookieDraftId?: string; userId?: string | null } = {},
) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  const headers = new Headers();
  if (cookieDraftId) headers.set('Cookie', `forms_draft_id=${encodeURIComponent(cookieDraftId)}`);
  h.ctx.user = userId
    ? {
        id: userId,
        display_name: 'Test User',
        email: 'user@example.org',
        linkedAccounts: [],
      }
    : null;
  return action({
    request: new Request('http://localhost/forms/science/public-form/1', {
      method: 'POST',
      headers,
      body: formData,
    }),
    params: { siteName: 'science', formName: 'public-form', pageName: '1' },
  } as never);
}

function saveFieldsPayload() {
  return {
    intent: 'save-fields',
    payload: JSON.stringify({ title: 'Updated title' }),
  };
}

describe('public form draft ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.ctx = {
      site: { id: 'site-1', name: 'science', title: 'Science', restricted: false },
      user: null,
    };
    h.dbGetForm.mockResolvedValue({
      id: FORM_ID,
      name: 'public-form',
      kind_id: 'kind-1',
      collections: [],
    });
    h.createDraftObject.mockResolvedValue('new-draft-id');
    h.getDraftObject.mockResolvedValue(null);
    h.claimDraftObject.mockResolvedValue(undefined);
    h.updateDraftObjectField.mockResolvedValue(true);
    h.submitForm.mockResolvedValue({ workId: 'work-1', submissionId: 'submission-1' });
  });

  it('ignores an objectId in the form body and starts a new draft', async () => {
    const result = await post({ ...saveFieldsPayload(), objectId: DRAFT_ID });

    expect(statusOf(result)).toBe(200);
    expect(h.createDraftObject).toHaveBeenCalledWith({ title: 'Updated title' }, null);
    expect(h.getDraftObject).not.toHaveBeenCalled();
    expect(h.updateDraftObjectField).not.toHaveBeenCalled();
  });

  it('redirects the form root to its first step', async () => {
    let response: unknown;
    try {
      await loader({
        request: new Request('http://localhost/forms/science/public-form'),
        params: { siteName: 'science', formName: 'public-form' },
      } as never);
    } catch (error) {
      response = error;
    }

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(302);
    expect((response as Response).headers.get('Location')).toBe(
      '/forms/science/public-form/format',
    );
  });

  it("does not save another user's draft and starts a fresh one", async () => {
    h.getDraftObject.mockResolvedValue({
      id: DRAFT_ID,
      created_by_id: OWNER_ID,
      data: { title: 'Mine' },
    });

    const result = await post(saveFieldsPayload(), {
      cookieDraftId: DRAFT_ID,
      userId: OTHER_USER_ID,
    });

    expect(statusOf(result)).toBe(200);
    expect(h.createDraftObject).toHaveBeenCalledWith({ title: 'Updated title' }, OTHER_USER_ID);
    expect(h.updateDraftObjectField).not.toHaveBeenCalled();
  });

  it("saves the owner's draft", async () => {
    h.getDraftObject.mockResolvedValue({
      id: DRAFT_ID,
      created_by_id: OWNER_ID,
      data: { title: 'Mine' },
    });

    const result = await post(saveFieldsPayload(), {
      cookieDraftId: DRAFT_ID,
      userId: OWNER_ID,
    });

    expect(statusOf(result)).toBe(200);
    expect(h.updateDraftObjectField).toHaveBeenCalledWith(
      DRAFT_ID,
      'title',
      'Updated title',
      OWNER_ID,
    );
  });

  it('still saves an anonymous draft after sign-in', async () => {
    h.getDraftObject.mockResolvedValue({
      id: DRAFT_ID,
      created_by_id: null,
      data: { title: 'Mine' },
    });

    const result = await post(saveFieldsPayload(), {
      cookieDraftId: DRAFT_ID,
      userId: OWNER_ID,
    });

    expect(statusOf(result)).toBe(200);
    expect(h.updateDraftObjectField).toHaveBeenCalledWith(
      DRAFT_ID,
      'title',
      'Updated title',
      OWNER_ID,
    );
  });

  it("refuses to submit another user's draft", async () => {
    h.getDraftObject.mockResolvedValue({
      id: DRAFT_ID,
      created_by_id: OWNER_ID,
      data: { title: 'Mine' },
    });

    const result = await post(
      { intent: 'submit', objectId: DRAFT_ID },
      { cookieDraftId: DRAFT_ID, userId: OTHER_USER_ID },
    );

    expect(statusOf(result)).toBe(400);
    expect(h.claimDraftObject).toHaveBeenCalledWith(DRAFT_ID, OTHER_USER_ID);
    expect(h.submitForm).not.toHaveBeenCalled();
  });
});
