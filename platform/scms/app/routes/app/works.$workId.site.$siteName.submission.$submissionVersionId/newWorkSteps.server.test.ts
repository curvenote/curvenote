/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';

const {
  userHasScope,
  getOwnedFormDraft,
  dbGetDraftWorkVersion,
  confirmWorkVersion,
  safeWorkVersionJsonUpdate,
} = vi.hoisted(() => ({
  userHasScope: vi.fn(),
  getOwnedFormDraft: vi.fn(),
  dbGetDraftWorkVersion: vi.fn(),
  confirmWorkVersion: vi.fn(),
  safeWorkVersionJsonUpdate: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const { draftLane } = (await importOriginal<typeof ScmsServer>()).sites.submissions.drafts;
  return {
    SecureContext: class {},
    userHasScope,
    safeWorkVersionJsonUpdate,
    sites: { submissions: { drafts: { getOwnedFormDraft, dbGetDraftWorkVersion, draftLane } } },
  };
});
vi.mock('../works.$workId.upload.$workVersionId/confirmWorkVersion.server', () => ({
  confirmWorkVersion,
}));
vi.mock('../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server', () => ({}));
vi.mock('../works.$workId.upload.$workVersionId/workVersionEdit.server', () => ({
  parseAuthorFieldMetadata: () => null,
}));
vi.mock('../../../extensions/client', () => ({ extensions: [] }));

import { saveDetailsStep } from './newWorkSteps.server';

const siteCtx = { user: { id: 'u_wang' }, $config: {}, site: { name: 'test-site' } } as never;

function nextForm() {
  const form = new FormData();
  form.set('intent', 'next');
  return form;
}

describe('saveDetailsStep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userHasScope.mockReturnValue(true);
    getOwnedFormDraft.mockResolvedValue({
      workId: 'w_4f2a',
      work_version_id: 'wv_7d31',
      workVersionDraft: true,
    });
    dbGetDraftWorkVersion.mockResolvedValue({
      title: 'A careful note-taking strategy',
      metadata: { files: { 'manuscript.docx': { slot: 'manuscript' } } },
    });
    confirmWorkVersion.mockResolvedValue({ ok: true });
  });

  it('refuses Next with the manuscript message when no manuscript is uploaded', async () => {
    dbGetDraftWorkVersion.mockResolvedValue({
      title: 'A careful note-taking strategy',
      metadata: {},
    });
    const saved = await saveDetailsStep(siteCtx, {
      submissionVersionId: 'sv_81c2',
      form: nextForm(),
    });
    expect(saved).toEqual({ ok: false, message: 'Choose a manuscript on Files to continue' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
  });

  it("drops the site's start marker from the work version once Details confirms it", async () => {
    const saved = await saveDetailsStep(siteCtx, {
      submissionVersionId: 'sv_81c2',
      form: nextForm(),
    });
    expect(saved).toEqual({ ok: true });
    expect(safeWorkVersionJsonUpdate).toHaveBeenCalledOnce();
    const [workVersionId, modify] = safeWorkVersionJsonUpdate.mock.calls[0];
    expect(workVersionId).toBe('wv_7d31');
    const files = { 'manuscript.docx': { slot: 'manuscript' } };
    expect(modify({ 'test-site': {}, checks: { enabled: [] }, files })).toEqual({
      checks: { enabled: [] },
      files,
    });
    expect(modify({ checks: { enabled: [] } })).toBeNull();
  });

  it('keeps the start marker when the confirm fails', async () => {
    confirmWorkVersion.mockResolvedValue({ ok: false, message: 'Upload your manuscript' });
    const saved = await saveDetailsStep(siteCtx, {
      submissionVersionId: 'sv_81c2',
      form: nextForm(),
    });
    expect(saved).toEqual({ ok: false, message: 'Upload your manuscript' });
    expect(safeWorkVersionJsonUpdate).not.toHaveBeenCalled();
  });

  it('refuses an unknown intent with the reload message and does not confirm', async () => {
    const form = new FormData();
    form.set('intent', 'nxt');
    const saved = await saveDetailsStep(siteCtx, { submissionVersionId: 'sv_81c2', form });
    expect(saved).toEqual({ ok: false, message: 'Reload the page and try again' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
  });

  it('refuses to confirm the work for an owner who cannot upload works', async () => {
    userHasScope.mockReturnValue(false);
    getOwnedFormDraft.mockResolvedValue({
      workId: 'w_4f2a',
      work_version_id: 'wv_7d31',
      workVersionDraft: true,
    });
    const form = new FormData();
    form.set('intent', 'next');
    const saved = await saveDetailsStep(siteCtx, {
      submissionVersionId: 'sv_81c2',
      form,
    });
    expect(userHasScope).toHaveBeenCalledWith(expect.anything(), 'app:works:upload');
    expect(saved).toEqual({ ok: false, message: 'You do not have permission to upload files' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
  });
});
