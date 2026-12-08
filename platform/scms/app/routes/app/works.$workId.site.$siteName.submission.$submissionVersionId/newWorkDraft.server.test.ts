/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';
import { data } from 'react-router';

const {
  getFormTemplate,
  handleWorkVersionEdit,
  userHasScope,
  findWorkByVersion,
  startDraftVersion,
  endDraftVersionIfEmpty,
  dbGetFormDraft,
} = vi.hoisted(() => ({
  getFormTemplate: vi.fn(),
  handleWorkVersionEdit: vi.fn(),
  userHasScope: vi.fn(),
  findWorkByVersion: vi.fn(),
  startDraftVersion: vi.fn(),
  endDraftVersionIfEmpty: vi.fn(),
  dbGetFormDraft: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  const { draftLane, addedFilePaths, newVersionCdnKey } = actual.sites.submissions.drafts;
  return {
    SecureContext: class {},
    userHasScope,
    findWorkByVersion,
    sites: {
      submissions: {
        drafts: {
          draftLane,
          addedFilePaths,
          newVersionCdnKey,
          startDraftVersion,
          endDraftVersionIfEmpty,
          dbGetFormDraft,
        },
      },
    },
  };
});
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, getFormTemplate };
});
vi.mock('../works.$workId.upload.$workVersionId/confirmWorkVersion.server', () => ({
  confirmWorkVersion: vi.fn(),
}));
vi.mock('../works.$workId.upload.$workVersionId/workVersionEdit.server', () => ({
  handleWorkVersionEdit,
}));
vi.mock('../../../extensions/client', () => ({ extensions: [] }));

import { draftForm, handleUploadEdit } from './newWorkDraft.server';

const filesStep = {
  type: 'files' as const,
  title: 'Files',
  certification: 'I confirm these are the files to send.',
  slots: [
    { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
    { slot: 'figures', label: 'Figures' },
  ],
};
const template: ScmsCore.FormTemplate = {
  id: 'test-site-upload',
  version: 1,
  title: 'Test site upload',
  steps: [filesStep, { type: 'checks', title: 'Checks' }, { type: 'preview', title: 'Preview' }],
};
const ctx = {
  user: { id: 'u_wang' },
  $config: {},
  site: { id: 'site_test', name: 'test-site' },
} as never;

const DRAFT_ID = 'sv_81c2';

function formDraft(
  workVersionDraft: boolean,
  workConfirmedVersions = 0,
  work_version_id = 'wv_7d31',
) {
  return {
    id: DRAFT_ID,
    workId: 'w_4f2a',
    work_version_id,
    stamp: { template: 'test-site-upload' },
    workVersionDraft,
    workConfirmedVersions,
  } as never;
}

const confirmedDraft = formDraft(false, 1);
const newVersionDraft = formDraft(true, 1, 'wv_9e04');

function posted(intent: string, path?: string) {
  const form = new FormData();
  form.set('intent', intent);
  if (path) {
    form.set('path', path);
  }
  return form;
}

type Refusal = { data: { error: { message: string } }; init: { status: number } };

beforeEach(() => {
  getFormTemplate.mockReset();
  getFormTemplate.mockReturnValue(template);
  handleWorkVersionEdit.mockReset();
  handleWorkVersionEdit.mockResolvedValue({ ok: true });
  userHasScope.mockReset();
  userHasScope.mockReturnValue(true);
  startDraftVersion.mockReset();
  startDraftVersion.mockResolvedValue({ ok: true });
  endDraftVersionIfEmpty.mockReset();
  endDraftVersionIfEmpty.mockResolvedValue({ ok: true, ended: false });
  dbGetFormDraft.mockReset();
  dbGetFormDraft.mockResolvedValue(newVersionDraft);
  findWorkByVersion.mockReset();
});

describe('draftForm', () => {
  it('starts a draft for a new work with Files', () => {
    expect(draftForm(ctx, formDraft(true))?.steps[0].type).toBe('files');
  });

  it('keeps the steps of the form for a draft on a confirmed work version', () => {
    expect(draftForm(ctx, formDraft(false))?.steps).toEqual(template.steps);
  });

  it('keeps the steps of the form for a draft on a new version of a confirmed work', () => {
    expect(draftForm(ctx, newVersionDraft)?.steps).toEqual(template.steps);
  });

  it("keeps a form's steps when it has no Files step to start an upload from", () => {
    const withoutFiles = { ...template, steps: template.steps.slice(1) };
    getFormTemplate.mockReturnValue(withoutFiles);
    expect(draftForm(ctx, formDraft(true))?.steps).toEqual(withoutFiles.steps);
  });
});

describe('handleUploadEdit', () => {
  it("sends a new work's file edits to the upload page's handler with the Files step's slots and other files", async () => {
    const form = posted('stage');
    const response = await handleUploadEdit(ctx, formDraft(true), form);
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: 'w_4f2a',
        workVersionId: 'wv_7d31',
        uploadConfig: {
          manuscript: expect.objectContaining({ slot: 'manuscript', optional: false }),
          figures: expect.objectContaining({ slot: 'figures', optional: true, multiple: true }),
          other: expect.objectContaining({ slot: 'other', optional: true, multiple: true }),
        },
      },
      form,
    );
    expect(response).toEqual({ ok: true });
  });

  it.each(['complete', 'remove', 'clear-extracted-metadata'])(
    'refuses %s on a draft for a confirmed work version',
    async (intent) => {
      const response = (await handleUploadEdit(ctx, confirmedDraft, posted(intent))) as Refusal;
      expect(response.init.status).toBe(403);
      expect(response.data.error.message).toBe(
        "This work's files can't change from its submission",
      );
      expect(handleWorkVersionEdit).not.toHaveBeenCalled();
    },
  );

  it('asks for a reload when the form has no Files step to upload into', async () => {
    getFormTemplate.mockReturnValue({ ...template, steps: template.steps.slice(1) });
    const response = (await handleUploadEdit(ctx, formDraft(true), posted('stage'))) as Refusal;
    expect(response.init.status).toBe(400);
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it('refuses an owner who cannot upload works', async () => {
    userHasScope.mockReturnValue(false);
    const response = (await handleUploadEdit(ctx, formDraft(true), posted('stage'))) as Refusal;
    expect(userHasScope).toHaveBeenCalledWith(expect.anything(), 'app:works:upload');
    expect(response.init.status).toBe(403);
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it('starts a draft version on the first file staged for a confirmed work, then stages it there', async () => {
    const form = posted('stage');
    const response = await handleUploadEdit(ctx, confirmedDraft, form);
    expect(startDraftVersion).toHaveBeenCalledWith(expect.anything(), confirmedDraft, 'test-site');
    expect(dbGetFormDraft).toHaveBeenCalledWith('site_test', DRAFT_ID);
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workId: 'w_4f2a', workVersionId: 'wv_9e04' }),
      form,
    );
    expect(response).toEqual({ ok: true });
  });

  it('refuses the file with the reason a draft version could not start', async () => {
    const message =
      "You can't add files here, because this work has a new version with files in progress on its work page. You can still send the files below. To add files, finish that version on the work page, then choose Submit to a venue there again.";
    startDraftVersion.mockResolvedValue({ ok: false, message });
    const response = (await handleUploadEdit(ctx, confirmedDraft, posted('stage'))) as Refusal;
    expect(response.init.status).toBe(403);
    expect(response.data.error.message).toBe(message);
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it('starts no draft version for an owner who cannot upload works', async () => {
    userHasScope.mockReturnValue(false);
    const response = (await handleUploadEdit(ctx, confirmedDraft, posted('stage'))) as Refusal;
    expect(response.init.status).toBe(403);
    expect(startDraftVersion).not.toHaveBeenCalled();
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it('stages on the draft version already started, even when no added file was saved yet', async () => {
    await handleUploadEdit(ctx, newVersionDraft, posted('stage'));
    expect(startDraftVersion).not.toHaveBeenCalled();
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workVersionId: 'wv_9e04' }),
      expect.any(FormData),
    );
  });

  describe('removing a file on a new version', () => {
    const v1Path = 'cdn_v1/paper.pdf';
    const addedPath = `${DRAFT_ID}/table-s1.xlsx`;

    beforeEach(() => {
      findWorkByVersion.mockResolvedValue({
        cdn_key: DRAFT_ID,
        metadata: {
          files: {
            [v1Path]: { path: v1Path, slot: 'manuscript' },
            [addedPath]: { path: addedPath, slot: 'figures' },
          },
        },
      });
    });

    it('removes a file added since the version started, then ends the version if it is empty', async () => {
      const form = posted('remove', addedPath);
      const response = await handleUploadEdit(ctx, newVersionDraft, form);
      expect(findWorkByVersion).toHaveBeenCalledWith('wv_9e04');
      expect(handleWorkVersionEdit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ workVersionId: 'wv_9e04' }),
        form,
      );
      expect(endDraftVersionIfEmpty).toHaveBeenCalledWith(
        expect.anything(),
        newVersionDraft,
        'test-site',
      );
      expect(response).toEqual({ ok: true });
    });

    it('answers with the failed remove when the version keeps its added file', async () => {
      const failed = data(
        { error: { type: 'general', error: 'Failed to remove file' } },
        { status: 500 },
      );
      handleWorkVersionEdit.mockResolvedValue(failed);
      const response = await handleUploadEdit(ctx, newVersionDraft, posted('remove', addedPath));
      expect(response).toBe(failed);
    });

    it('tells the author why the version could not end after the file was removed', async () => {
      const message = 'This draft changed while you were saving. Reload the page and try again.';
      endDraftVersionIfEmpty.mockResolvedValue({ ok: false, message });
      const response = (await handleUploadEdit(
        ctx,
        newVersionDraft,
        posted('remove', addedPath),
      )) as Refusal;
      expect(response.init.status).toBe(409);
      expect(response.data.error.message).toBe(message);
    });

    it('lets an unknown error from ending the version reach the error page', async () => {
      const crash = new Error('connection reset');
      endDraftVersionIfEmpty.mockRejectedValue(crash);
      await expect(
        handleUploadEdit(ctx, newVersionDraft, posted('remove', addedPath)),
      ).rejects.toBe(crash);
    });

    it.each([
      ['a file version 1 already has', v1Path],
      ['no file', undefined],
    ])('refuses to remove %s', async (_, path) => {
      const response = (await handleUploadEdit(
        ctx,
        newVersionDraft,
        posted('remove', path),
      )) as Refusal;
      expect(response.init.status).toBe(403);
      expect(response.data.error.message).toBe(
        "This work's files can't change from its submission",
      );
      expect(handleWorkVersionEdit).not.toHaveBeenCalled();
      expect(endDraftVersionIfEmpty).not.toHaveBeenCalled();
    });
  });
});
