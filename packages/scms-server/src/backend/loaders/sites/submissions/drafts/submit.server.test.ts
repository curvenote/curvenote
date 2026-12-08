// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getOwnedFormDraft, dbCheckCategorizeChoice, submitRevision, getPrismaClient } = vi.hoisted(
  () => ({
    getOwnedFormDraft: vi.fn(),
    dbCheckCategorizeChoice: vi.fn(),
    submitRevision: vi.fn(),
    getPrismaClient: vi.fn(),
  }),
);

vi.mock('./access.server.js', () => ({ getOwnedFormDraft, dbUpdateDraftVersion: vi.fn() }));
vi.mock('./categorize.server.js', () => ({ dbCheckCategorizeChoice }));
vi.mock('./submitRevision.server.js', () => ({ submitRevision }));
vi.mock('../../../../prisma.server.js', () => ({ getPrismaClient }));
vi.mock('../../../../scopes.helpers.server.js', () => ({ userCanSubmitToSite: () => true }));
vi.mock('../../../../../workflow/utils.server.js', () => ({ dbGetWorkflowForCollection: vi.fn() }));
vi.mock('../create.server.js', () => ({ notifyNewSubmissionCreated: vi.fn() }));

import { submit } from './submit.server.js';

const ctx = { user: { id: 'u_wang' }, site: { id: 'site_test' } } as never;

function draftOn({ workVersionDraft, revision }: { workVersionDraft: boolean; revision: boolean }) {
  return {
    id: 'sv_81c2',
    workVersionDraft,
    workConfirmedVersions: 1,
    revision,
    submission: { id: 's_1', collection_id: 'c_1', kind_id: 'k_1' },
  };
}

const refused = { ok: false, message: 'Choose a collection that is open for submissions' };

beforeEach(() => {
  vi.clearAllMocks();
  dbCheckCategorizeChoice.mockResolvedValue(refused);
  submitRevision.mockResolvedValue({ ok: true });
});

describe('submit', () => {
  it.each([
    ['a first submission', false],
    ['a revision', true],
  ])('sends nothing for %s whose work version is still a draft', async (_, revision) => {
    getOwnedFormDraft.mockResolvedValue(draftOn({ workVersionDraft: true, revision }));

    const submitted = await submit(ctx, [], 'sv_81c2');

    expect(submitted).toEqual({
      ok: false,
      message: 'Files changed while you were submitting. Check the files and submit again.',
    });
    expect(dbCheckCategorizeChoice).not.toHaveBeenCalled();
    expect(submitRevision).not.toHaveBeenCalled();
    expect(getPrismaClient).not.toHaveBeenCalled();
  });

  it('goes on to submit a draft on a confirmed work version', async () => {
    getOwnedFormDraft.mockResolvedValue(draftOn({ workVersionDraft: false, revision: false }));

    const submitted = await submit(ctx, [], 'sv_81c2');

    expect(dbCheckCategorizeChoice).toHaveBeenCalled();
    expect(submitted).toEqual(refused);
  });

  it('goes on to submit a revision on a confirmed work version', async () => {
    getOwnedFormDraft.mockResolvedValue(draftOn({ workVersionDraft: false, revision: true }));

    const submitted = await submit(ctx, [], 'sv_81c2');

    expect(submitRevision).toHaveBeenCalled();
    expect(submitted).toEqual({ ok: true });
  });
});
