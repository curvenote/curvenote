/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';
import type * as ScmsServer from '@curvenote/scms-server';

const {
  saveFiles,
  saveWorkFields,
  answerAuthorLookup,
  dbGetFormDraft,
  getFormTemplate,
  handleWorkVersionEdit,
  dbGetDraftWorkVersion,
  confirmWorkVersion,
  loadWorkUploadDetails,
  findWorkByVersion,
  submit,
  saveResumeStep,
  startDraftVersion,
  endDraftVersionIfEmpty,
  draftVersionRefusal,
  userCanAddVersion,
  safeWorkVersionJsonUpdate,
  dbReturnUnsubmittedVersionToDraft,
  userHasScope,
} = vi.hoisted(() => ({
  saveFiles: vi.fn(),
  saveWorkFields: vi.fn(),
  answerAuthorLookup: vi.fn(),
  dbGetFormDraft: vi.fn(),
  getFormTemplate: vi.fn(),
  handleWorkVersionEdit: vi.fn(),
  dbGetDraftWorkVersion: vi.fn(),
  confirmWorkVersion: vi.fn(),
  loadWorkUploadDetails: vi.fn(),
  findWorkByVersion: vi.fn(),
  submit: vi.fn(),
  saveResumeStep: vi.fn(),
  startDraftVersion: vi.fn(),
  endDraftVersionIfEmpty: vi.fn(),
  draftVersionRefusal: vi.fn(),
  userCanAddVersion: vi.fn(),
  safeWorkVersionJsonUpdate: vi.fn(),
  dbReturnUnsubmittedVersionToDraft: vi.fn(),
  userHasScope: vi.fn(),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const { draftLane, addedFilePaths, newVersionCdnKey } = (
    await importOriginal<typeof ScmsServer>()
  ).sites.submissions.drafts;
  return {
    SiteContextWithUser: class {
      site: unknown;
      constructor(_ctx: unknown, site: unknown) {
        this.site = site;
      }
    },
    SecureContext: class {},
    safeWorkVersionJsonUpdate,
    userHasScope,
    getPrimaryDomain: () => ({ hostname: 'test-site.curve.space' }),
    isAuthorLookupIntent: (intent: unknown) => intent === 'search-ror',
    answerAuthorLookup,
    findWorkByVersion,
    sites: {
      dbGetSite: vi.fn(async () => ({
        id: 'site_test',
        name: 'test-site',
        title: 'Test Site',
        description: 'Preprint server for the biological sciences',
        metadata: { logo: 'test-site.svg' },
        submissionKinds: [],
        domains: [],
      })),
      submissions: {
        drafts: {
          dbGetFormDraft,
          getOwnedFormDraft: vi.fn(async () => dbGetFormDraft()),
          dbGetDraftWorkVersion,
          userCanChangeDraft: vi.fn(async () => true),
          saveFiles,
          saveWorkFields,
          submit,
          saveResumeStep,
          dbGetCategorizeData: vi.fn(async () => ({ collections: [], siteKinds: [] })),
          dbGetDraftWorkFiles: vi.fn(async () => []),
          draftLane,
          addedFilePaths,
          newVersionCdnKey,
          startDraftVersion,
          endDraftVersionIfEmpty,
          draftVersionRefusal,
          userCanAddVersion,
          dbReturnUnsubmittedVersionToDraft,
        },
      },
    },
  };
});
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, getFormTemplate };
});
vi.mock(
  '../works.$workId.upload.$workVersionId/workVersionEdit.server',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    handleWorkVersionEdit,
  }),
);
vi.mock('../works.$workId.upload.$workVersionId/confirmWorkVersion.server', () => ({
  confirmWorkVersion,
}));
vi.mock('../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server', () => ({
  loadWorkUploadDetails,
}));
vi.mock('../../../extensions/client', () => ({ extensions: [] }));
vi.mock('../../../extensions/server', () => ({ extensions: [] }));

import { CHECKS_FIELD, stepAfterConfirm, withNewWorkSteps } from '@curvenote/scms-core';
import { sites } from '@curvenote/scms-server';
import { draftAction, loadDraft } from './draft.server';
import { draftHref } from './draftHref';

const params = { workId: 'w_4f2a', siteName: 'test-site', submissionVersionId: 'sv_81c2' };
const ctx = { user: { id: 'u_wang' }, $config: {} } as never;
const checksTemplate = {
  version: 1,
  title: 'Submit to Test Site',
  steps: [
    { type: 'checks', title: 'Checks', licenses: [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }] },
    { type: 'preview', title: 'Preview' },
  ],
};
const newWorkTemplate = {
  id: 'test-form',
  version: 1,
  title: 'Submit to Test Site',
  steps: [
    {
      type: 'files',
      title: 'Files',
      certification: 'I confirm these are the files to send.',
      slots: [{ slot: 'manuscript', label: 'Manuscript' }],
    },
    { type: 'preview', title: 'Preview' },
  ],
};

function formDraft(workVersionDraft: boolean, workConfirmedVersions = 0) {
  return {
    id: 'sv_81c2',
    workConfirmedVersions,
    workId: 'w_4f2a',
    work_version_id: 'wv_7d31',
    stamp: { template: 'test-form' },
    workVersionDraft,
    submission: { collection_id: null, kind_id: null },
    revision: false,
    metadata: {},
  };
}

beforeEach(() => {
  dbGetFormDraft.mockReset();
  dbGetFormDraft.mockResolvedValue(formDraft(false));
  getFormTemplate.mockReset();
  getFormTemplate.mockReturnValue(checksTemplate);
  handleWorkVersionEdit.mockReset();
  handleWorkVersionEdit.mockResolvedValue({ ok: true });
  confirmWorkVersion.mockReset();
  confirmWorkVersion.mockResolvedValue({ ok: true, dispatchedChecks: [] });
  loadWorkUploadDetails.mockReset();
  findWorkByVersion.mockReset();
  findWorkByVersion.mockResolvedValue({ id: 'w_4f2a', version_id: 'wv_7d31' });
  saveResumeStep.mockReset();
  saveResumeStep.mockResolvedValue({ ok: true });
  submit.mockReset();
  startDraftVersion.mockReset();
  startDraftVersion.mockResolvedValue({ ok: true });
  endDraftVersionIfEmpty.mockReset();
  endDraftVersionIfEmpty.mockResolvedValue({ ok: true, ended: true });
  draftVersionRefusal.mockReset();
  draftVersionRefusal.mockResolvedValue(undefined);
  userCanAddVersion.mockReset();
  userCanAddVersion.mockResolvedValue(true);
  safeWorkVersionJsonUpdate.mockReset();
  dbReturnUnsubmittedVersionToDraft.mockReset();
  dbReturnUnsubmittedVersionToDraft.mockResolvedValue(true);
  userHasScope.mockReset();
  userHasScope.mockReturnValue(true);
});

const v1Path = 'cdn_v1/paper.pdf';
const addedPath = 'sv_81c2/table-s1.xlsx';

function workOnVersion(paths: string[]) {
  const files = Object.fromEntries(paths.map((path) => [path, { path, slot: 'manuscript' }]));
  return { id: 'w_4f2a', version_id: 'wv_7d31', cdn_key: 'sv_81c2', metadata: { files } };
}

function post(search: string, entries: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(entries)) {
    form.set(name, value);
  }
  return draftAction(ctx, params, new URLSearchParams(search), form);
}

describe('draftAction on the Checks step', () => {
  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it('saves the filled fields and stays on the step', async () => {
    const response = await post('step=1', {
      intent: 'save',
      [CHECKS_FIELD.license]: 'CC-BY-4.0',
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { license: 'CC-BY-4.0' },
    });
    expect((response as Response).headers.get('Location')).toBe(
      '/app/works/w_4f2a/site/test-site/submission/sv_81c2?step=1',
    );
  });

  it("saves the step's statement for a ticked none box", async () => {
    getFormTemplate.mockReturnValue({
      ...checksTemplate,
      steps: [{ type: 'checks', title: 'Checks', noFunding: 'Unfunded.' }, checksTemplate.steps[1]],
    });
    await post('step=1', { intent: 'save', [CHECKS_FIELD.noFunding]: 'on' });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { funding: 'Unfunded.' },
    });
  });

  it('refuses an award without its funder on the Checks step', async () => {
    const response = await post('step=1', {
      intent: 'next',
      [CHECKS_FIELD.funder]: '',
      [CHECKS_FIELD.award]: 'R01-GM123456',
    });
    expect(response).toEqual({ error: 'Add the funder of award R01-GM123456' });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });

  it("saves the author editor's value posted with the step together with the filled fields", async () => {
    const authorMetadata = { authors: [], affiliations: [] };
    await post('step=1', {
      intent: 'next',
      [CHECKS_FIELD.phone]: '+1 617 555 0100',
      authorMetadata: JSON.stringify(authorMetadata),
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { phone: '+1 617 555 0100', authorMetadata },
    });
  });

  it("saves the author editor's payload without needing a step in the address", async () => {
    const authorMetadata = { authors: [], affiliations: [] };
    const response = await post('', {
      intent: 'update-author-metadata',
      authorMetadata: JSON.stringify(authorMetadata),
    });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata },
    });
    expect(response).toEqual({ ok: true });
  });

  it("answers the author editor's lookups without needing a step in the address", async () => {
    answerAuthorLookup.mockResolvedValue({ results: [] });
    const response = await post('', { intent: 'search-ror', q: 'Harvard' });
    expect(answerAuthorLookup).toHaveBeenCalledWith('search-ror', expect.any(FormData));
    expect(response).toEqual({ results: [] });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });

  it('answers the author editor with an error message it can show', async () => {
    const response = await post('', { intent: 'update-author-metadata', authorMetadata: '{' });
    expect(response).toEqual({ error: { message: 'Reload the page and try again' } });
    expect(saveWorkFields).not.toHaveBeenCalled();
  });
});

describe('loadDraft', () => {
  it('starts the form with Files for a new work, where the article is dropped', async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.template.steps.map(({ type }) => type)).toEqual(['files', 'details', 'preview']);
  });

  it("shows the form's own steps for a confirmed work version", async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.template.steps).toEqual(newWorkTemplate.steps);
  });

  it("loads the upload page's details and slots for a new work", async () => {
    const details = { cdnKey: 'cdn_w_4f2a', title: '' };
    loadWorkUploadDetails.mockResolvedValue(details);
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.uploadDetails).toBe(details);
    expect(Object.keys(loaded?.uploadConfig ?? {})).toEqual(['manuscript', 'other']);
  });

  it("sends the owner back to the work when a new work's version is gone", async () => {
    findWorkByVersion.mockResolvedValue(null);
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const thrown = await loadDraft(ctx, params, new URLSearchParams()).catch((error) => error);
    expect((thrown as Response).headers.get('Location')).toBe('/app/works/w_4f2a');
  });

  it("loads the site's header: title, description and logo, without its domain", async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.site).toEqual({
      title: 'Test Site',
      description: 'Preprint server for the biological sciences',
      metadata: { logo: 'test-site.svg' },
    });
    expect(loaded).not.toHaveProperty('domain');
  });

  it("gives the Checks step's editor the licenses and statements the step offers", async () => {
    const licenses = [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }];
    getFormTemplate.mockReturnValue({
      ...checksTemplate,
      steps: [{ type: 'checks', title: 'Checks', licenses, noFunding: 'Unfunded.' }],
    });
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion('Gardeners take notes'));
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.checksEditing?.choices).toEqual({ licenses, noFunding: 'Unfunded.' });
  });

  it("loads version 1's files as a drop target stored under the draft's reserved key for a confirmed work version", async () => {
    loadWorkUploadDetails.mockResolvedValue({ cdnKey: 'cdn_v1', title: 'Coral heat stress' });
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    const reserved = sites.submissions.drafts.newVersionCdnKey({
      id: 'sv_81c2',
      work_version_id: 'wv_7d31',
    });
    expect(loaded?.uploadDetails).toEqual({ cdnKey: reserved, title: 'Coral heat stress' });
    expect(Object.keys(loaded?.uploadConfig ?? {})).toEqual(['manuscript', 'other']);
    expect(loaded?.uploadNote).toBeUndefined();
    expect(loaded?.addedPaths).toEqual([]);
    expect(loaded?.lane).toBe('confirmed');
  });

  it('shows why files cannot be added instead of a drop target when a draft version could not start', async () => {
    const message =
      "You can't add files here, because this work has a new version with files in progress on its work page. You can still send the files below. To add files, finish that version on the work page, then choose Submit to a venue there again.";
    draftVersionRefusal.mockResolvedValue(message);
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.uploadNote).toBe(message);
    expect(loaded?.uploadDetails).toBeUndefined();
    expect(loadWorkUploadDetails).not.toHaveBeenCalled();
  });

  it('offers no drop target and no note on a confirmed work version to an owner who cannot upload works', async () => {
    userHasScope.mockReturnValue(false);
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.uploadDetails).toBeUndefined();
    expect(loaded?.uploadNote).toBeUndefined();
    expect(loaded?.addedPaths).toEqual([]);
    expect(draftVersionRefusal).not.toHaveBeenCalled();
  });

  it('offers no drop target and no note on a confirmed work version to an owner who cannot add a version to the work', async () => {
    userCanAddVersion.mockResolvedValue(false);
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(userCanAddVersion).toHaveBeenCalledWith(expect.anything(), 'w_4f2a');
    expect(loaded?.uploadDetails).toBeUndefined();
    expect(loaded?.uploadNote).toBeUndefined();
    expect(loaded?.addedPaths).toEqual([]);
    expect(draftVersionRefusal).not.toHaveBeenCalled();
  });

  it('lists the files added on a new version, without a Details step', async () => {
    loadWorkUploadDetails.mockResolvedValue({ cdnKey: 'sv_81c2', title: 'Coral heat stress' });
    findWorkByVersion.mockResolvedValue(workOnVersion([v1Path, addedPath]));
    dbGetFormDraft.mockResolvedValue(formDraft(true, 1));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.template.steps).toEqual(newWorkTemplate.steps);
    expect(loaded?.addedPaths).toEqual([addedPath]);
    expect(loaded?.lane).toBe('new-version');
  });

  it.each([
    ['cannot upload works', () => userHasScope.mockReturnValue(false)],
    ['cannot add a version to the work', () => userCanAddVersion.mockResolvedValue(false)],
  ])(
    'marks the added files on a new version without a drop target to an owner who %s',
    async (_, refuse) => {
      refuse();
      findWorkByVersion.mockResolvedValue(workOnVersion([v1Path, addedPath]));
      dbGetFormDraft.mockResolvedValue(formDraft(true, 1));
      getFormTemplate.mockReturnValue(newWorkTemplate);
      const loaded = await loadDraft(ctx, params, new URLSearchParams());
      expect(loaded?.addedPaths).toEqual([addedPath]);
      expect(loaded?.uploadDetails).toBeUndefined();
      expect(loaded?.uploadConfig).toBeUndefined();
    },
  );

  it('lists no added files for a new work, whose files are all its own', async () => {
    loadWorkUploadDetails.mockResolvedValue({ cdnKey: 'sv_81c2', title: '' });
    findWorkByVersion.mockResolvedValue(workOnVersion([addedPath]));
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.addedPaths).toEqual([]);
    expect(loaded?.lane).toBe('new-work');
  });
});

describe('the step a draft resumes at', () => {
  const savedOnPreview = {
    form: { template: 'test-form', version: 1, resumeStep: { index: 1, version: 1 } },
  };

  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
    submit.mockResolvedValue({ ok: true });
  });

  it('opens a draft without a step in the address at the step it saved', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false), metadata: savedOnPreview });
    const loaded = await loadDraft(ctx, params, new URLSearchParams());
    expect(loaded?.stepIndex).toBe(1);
  });

  it('opens the step in the address over the one the draft saved', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false), metadata: savedOnPreview });
    const loaded = await loadDraft(ctx, params, new URLSearchParams('step=1'));
    expect(loaded?.stepIndex).toBe(0);
  });

  it('keeps the furthest step the draft reached when it opens an earlier one', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({
      ...formDraft(false),
      metadata: {
        form: {
          template: 'test-form',
          version: 1,
          resumeStep: { index: 0, version: 1, furthest: 1 },
        },
      },
    });
    const loaded = await loadDraft(ctx, params, new URLSearchParams('step=1'));
    expect(loaded?.stepIndex).toBe(0);
    expect(loaded?.furthestStep).toBe(1);
  });

  it('counts the step saved before the furthest step was kept as the furthest', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false), metadata: savedOnPreview });
    const loaded = await loadDraft(ctx, params, new URLSearchParams('step=1'));
    expect(loaded?.furthestStep).toBe(1);
  });

  it('counts the step on screen as reached for a draft that saved none', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft.mockResolvedValue(formDraft(false));
    const loaded = await loadDraft(ctx, params, new URLSearchParams('step=2'));
    expect(loaded?.furthestStep).toBe(1);
  });

  it.each(['save', 'finish-later'])('saves the current step on %s', async (intent) => {
    await post('step=1', { intent });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 0,
      version: 1,
    });
  });

  it('shows why the step could not be saved instead of moving on', async () => {
    const message = 'This draft changed while you were saving. Reload the page and try again.';
    saveResumeStep.mockResolvedValue({ ok: false, message });
    expect(await post('step=1', { intent: 'next' })).toEqual({ error: message });
  });

  it('saves the step Next goes to', async () => {
    await post('step=1', { intent: 'next' });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 1,
      version: 1,
    });
  });

  it('saves the step and its answers when the author leaves, and stays on the page', async () => {
    const response = await post('step=1', { intent: 'leave', [CHECKS_FIELD.license]: 'CC-BY-4.0' });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { license: 'CC-BY-4.0' },
    });
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 0,
      version: 1,
    });
    expect(response).toEqual({ ok: true });
  });

  it('tells the author why the step could not be saved when they leave', async () => {
    const response = await post('step=1', {
      intent: 'leave',
      [CHECKS_FIELD.funder]: '',
      [CHECKS_FIELD.award]: 'R01-GM123456',
    });
    expect(response).toEqual({ error: 'Add the funder of award R01-GM123456' });
    expect(saveResumeStep).not.toHaveBeenCalled();
  });

  it('saves no step when the step itself is refused', async () => {
    saveWorkFields.mockResolvedValue({ ok: false, message: 'Add a license' });
    await post('step=1', { intent: 'next' });
    expect(saveResumeStep).not.toHaveBeenCalled();
  });

  it('saves no step on submit, since the version is no longer a draft', async () => {
    await post('step=2', { intent: 'submit' });
    expect(submit).toHaveBeenCalled();
    expect(saveResumeStep).not.toHaveBeenCalled();
  });
});

describe("draftAction on the upload page's edits", () => {
  beforeEach(() => {
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it.each([
    ['a new work', true],
    ['a confirmed work version', false],
  ])('saves the title of %s through the work fields', async (_, workVersionDraft) => {
    dbGetFormDraft.mockResolvedValue(formDraft(workVersionDraft));
    const title = 'FGFR2/3 signalling in the developing cortex';
    const response = await post('', { intent: 'update-title', title });
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { title },
    });
    expect(response).toEqual({ ok: true });
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
  });

  it("forwards a new work's file edits to the upload page's handler when the address has no ?step=", async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const response = await post('', { intent: 'stage', slot: 'manuscript' });
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workId: 'w_4f2a', workVersionId: 'wv_7d31' }),
      expect.any(FormData),
    );
    expect(response).toEqual({ ok: true });
  });

  it("starts a draft version with the address's site when a file is staged on a confirmed work version", async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetFormDraft
      .mockResolvedValueOnce(formDraft(false, 1))
      .mockResolvedValueOnce({ ...formDraft(true, 1), work_version_id: 'wv_9e04' });
    await post('', { intent: 'stage', slot: 'manuscript' });
    expect(startDraftVersion).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'test-site',
    );
    expect(handleWorkVersionEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ workVersionId: 'wv_9e04' }),
      expect.any(FormData),
    );
  });

  it('refuses file edits on a draft for a confirmed work version', async () => {
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const response = await post('', { intent: 'complete', slot: 'manuscript' });
    expect(response).toMatchObject({ init: { status: 403 } });
    expect(handleWorkVersionEdit).not.toHaveBeenCalled();
    expect(saveWorkFields).not.toHaveBeenCalled();
  });
});

const DETAILS_STEP = 'step=2';
const fgfrTitle = 'FGFR2/3 signalling in the developing cortex';
const wangAndZhu = {
  authors: [
    { id: 'wang', name: 'Wang', affiliationIds: [] },
    { id: 'zhu', name: 'Zhu', affiliationIds: [] },
  ],
  affiliations: [],
};

const manuscriptFiles = { 'manuscript.docx': { slot: 'manuscript' } };

function storedVersion(title: string, files: Record<string, unknown> = {}) {
  return {
    title,
    authors: ['Wang'],
    author_details: [{ id: 'wang', name: 'Wang', affiliationIds: [] }],
    metadata: { files },
  };
}

describe("draftAction on a new work's Files", () => {
  const FILES_STEP = 'step=1';

  beforeEach(() => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    saveFiles.mockReset();
    saveFiles.mockResolvedValue({ ok: true });
  });

  it('keeps the author on Files while dropped files are still uploading', async () => {
    const response = await post(FILES_STEP, { intent: 'next', uploading: 'on' });
    expect(response).toEqual({ error: 'Wait for your files to finish uploading' });
    expect(saveFiles).not.toHaveBeenCalled();
  });

  it('saves what is there when the author leaves while files upload', async () => {
    await post(FILES_STEP, { intent: 'finish-later', uploading: 'on' });
    expect(saveFiles).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ posted: { certified: false, rows: [] }, complete: false }),
    );
  });
});

describe("draftAction on a new work's Details", () => {
  beforeEach(() => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    dbGetDraftWorkVersion.mockReset();
    saveWorkFields.mockReset();
    saveWorkFields.mockResolvedValue({ ok: true });
  });

  it('sends the author back to Files when Details has no manuscript', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle));
    const response = await post(DETAILS_STEP, { intent: 'next', thumbnail: '' });
    expect(response).toEqual({ error: 'Choose a manuscript on Files to continue' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
  });

  it('asks for a title before confirming the work', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion('  ', manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ error: 'Add a title to continue' });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata: wangAndZhu },
    });
  });

  it('confirms a work with a typed title and nothing extracted, then goes to the step after Files', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify({ authors: [], affiliations: [] }),
      thumbnail: '',
    });
    expect(confirmWorkVersion).toHaveBeenCalledWith(
      expect.anything(),
      { workId: 'w_4f2a', workVersionId: 'wv_7d31' },
      { authorMetadata: { authors: [], affiliations: [] }, thumbnail: undefined },
    );
    expect((response as Response).headers.get('Location')).toBe(
      draftHref(params, stepAfterConfirm(newWorkTemplate as ScmsCore.FormTemplate)),
    );
  });

  it("saves the step after Files counted in the confirmed work's form, which drops Details", async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    await post(DETAILS_STEP, { intent: 'next', thumbnail: '' });
    const afterFiles = stepAfterConfirm(newWorkTemplate as ScmsCore.FormTemplate);
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: afterFiles,
      version: 1,
    });
    expect(newWorkTemplate.steps[afterFiles].type).toBe('preview');
  });

  it('keeps a new work on Details when the author leaves, without confirming it', async () => {
    const response = await post(DETAILS_STEP, {
      intent: 'leave',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ ok: true });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveResumeStep).toHaveBeenCalledWith(expect.anything(), 'sv_81c2', {
      index: 1,
      version: 1,
    });
  });

  it('confirms with the authors on screen, not the last saved ones', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
      thumbnail: 'fig1.webp',
    });
    expect(confirmWorkVersion).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      authorMetadata: wangAndZhu,
      thumbnail: 'fig1.webp',
    });
  });

  it("stays on Details with the confirm's message when it fails", async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const message = 'You do not have permission to dispatch checks for this work';
    confirmWorkVersion.mockResolvedValue({ ok: false, status: 403, type: 'general', message });
    const response = await post(DETAILS_STEP, {
      intent: 'next',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(response).toEqual({ error: message });
  });

  it('leaves Details for later without confirming the work, back to My Works', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(''));
    const response = await post(DETAILS_STEP, {
      intent: 'finish-later',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(saveWorkFields).toHaveBeenCalledWith(expect.anything(), {
      submissionVersionId: 'sv_81c2',
      change: { authorMetadata: wangAndZhu },
    });
    expect((response as Response).headers.get('Location')).toBe('/app/works');
  });

  it('saves Details without confirming the work', async () => {
    dbGetDraftWorkVersion.mockResolvedValue(storedVersion(fgfrTitle, manuscriptFiles));
    const response = await post(DETAILS_STEP, {
      intent: 'save',
      authorMetadata: JSON.stringify(wangAndZhu),
    });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect((response as Response).headers.get('Location')).toBe(draftHref(params, 1));
  });
});

describe("draftAction submitting a new work's draft", () => {
  it('refuses to submit before Details has confirmed the work version', async () => {
    dbGetFormDraft.mockResolvedValue(formDraft(true));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const lastStep = withNewWorkSteps(newWorkTemplate as never).steps.length;
    const response = await post(`step=${lastStep}`, { intent: 'submit' });
    expect(response).toEqual({ error: 'Finish the Details step before you submit' });
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('draftAction on a new version of a confirmed work', () => {
  const PREVIEW_STEP = 'step=2';

  beforeEach(() => {
    dbGetFormDraft.mockResolvedValue(formDraft(true, 1));
    getFormTemplate.mockReturnValue(newWorkTemplate);
    submit.mockResolvedValue({ ok: true });
    endDraftVersionIfEmpty.mockResolvedValue({ ok: true, ended: false });
  });

  it('confirms the new version as it is, drops its start marker, then submits', async () => {
    findWorkByVersion.mockResolvedValue(workOnVersion([v1Path, addedPath]));
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect(confirmWorkVersion).toHaveBeenCalledWith(
      expect.anything(),
      { workId: 'w_4f2a', workVersionId: 'wv_7d31' },
      {},
    );
    expect(safeWorkVersionJsonUpdate).toHaveBeenCalledWith('wv_7d31', expect.any(Function));
    const dropMarker = safeWorkVersionJsonUpdate.mock.calls[0][1];
    expect(dropMarker({ 'test-site': { from: 'wv_1' }, files: {} })).toEqual({ files: {} });
    expect(submit).toHaveBeenCalledWith(expect.anything(), [], 'sv_81c2');
    expect((response as Response).headers.get('Location')).toBe(draftHref(params));
  });

  it('submits nothing when the new version cannot be confirmed', async () => {
    findWorkByVersion.mockResolvedValue(workOnVersion([v1Path, addedPath]));
    const message = 'You do not have permission to dispatch checks for this work';
    confirmWorkVersion.mockResolvedValue({ ok: false, status: 403, type: 'general', message });
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect(response).toEqual({ error: message });
    expect(submit).not.toHaveBeenCalled();
  });

  it('puts the version back to a draft, keeping its start marker, when the site refuses the submission', async () => {
    const message = 'Choose a collection that is open for submissions';
    submit.mockResolvedValue({ ok: false, message });
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect(confirmWorkVersion).toHaveBeenCalled();
    expect(dbReturnUnsubmittedVersionToDraft).toHaveBeenCalledWith('wv_7d31', 'sv_81c2');
    expect(safeWorkVersionJsonUpdate).not.toHaveBeenCalled();
    expect(response).toEqual({ error: message });
  });

  it('puts the version back to a draft when the submission throws while still a draft', async () => {
    const refused = new Error('You can no longer submit to this site');
    submit.mockRejectedValue(refused);
    await expect(post(PREVIEW_STEP, { intent: 'submit' })).rejects.toBe(refused);
    expect(dbReturnUnsubmittedVersionToDraft).toHaveBeenCalledWith('wv_7d31', 'sv_81c2');
    expect(safeWorkVersionJsonUpdate).not.toHaveBeenCalled();
  });

  it('keeps the version confirmed and drops its start marker when the submission throws after it was sent', async () => {
    const notifyFailed = new Error('No Submission found');
    submit.mockRejectedValue(notifyFailed);
    dbReturnUnsubmittedVersionToDraft.mockResolvedValue(false);
    await expect(post(PREVIEW_STEP, { intent: 'submit' })).rejects.toBe(notifyFailed);
    expect(safeWorkVersionJsonUpdate).toHaveBeenCalledWith('wv_7d31', expect.any(Function));
  });

  it('reports a sent submission as sent, and logs it, when its start marker cannot be dropped', async () => {
    const markerFailed = new Error('Could not update the work version');
    safeWorkVersionJsonUpdate.mockRejectedValue(markerFailed);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect((response as Response).headers.get('Location')).toBe(draftHref(params));
    expect(dbReturnUnsubmittedVersionToDraft).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledWith(expect.any(String), markerFailed);
    logged.mockRestore();
  });

  it('ends the new version and sends the author back to Files when no added file was saved', async () => {
    endDraftVersionIfEmpty.mockResolvedValue({ ok: true, ended: true });
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect(endDraftVersionIfEmpty).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'sv_81c2' }),
      'test-site',
    );
    expect((response as Response).headers.get('Location')).toBe(draftHref(params, 0));
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it('tells the author why the new version could not end, and submits nothing', async () => {
    const message = 'This submission is no longer a draft';
    endDraftVersionIfEmpty.mockResolvedValue({ ok: false, message });
    const response = await post(PREVIEW_STEP, { intent: 'submit' });
    expect(response).toEqual({ error: message });
    expect(confirmWorkVersion).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it.each([
    ['cannot upload works', () => userHasScope.mockReturnValue(false)],
    ['cannot add a version to the work', () => userCanAddVersion.mockResolvedValue(false)],
  ])(
    'neither ends, confirms nor submits the new version for an owner who %s',
    async (_, refuse) => {
      refuse();
      const response = await post(PREVIEW_STEP, { intent: 'submit' });
      expect(response).toEqual({ error: 'You do not have permission to upload files' });
      expect(endDraftVersionIfEmpty).not.toHaveBeenCalled();
      expect(confirmWorkVersion).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
    },
  );

  it('confirms and submits when the new version was not ended', async () => {
    findWorkByVersion.mockResolvedValue(workOnVersion([v1Path, addedPath]));
    await post(PREVIEW_STEP, { intent: 'submit' });
    expect(endDraftVersionIfEmpty).toHaveBeenCalled();
    expect(confirmWorkVersion).toHaveBeenCalled();
    expect(submit).toHaveBeenCalled();
  });

  it('goes back to the work page on Save and close', async () => {
    const response = await post('step=1', { intent: 'finish-later', certified: 'on' });
    expect((response as Response).headers.get('Location')).toBe('/app/works/w_4f2a');
  });
});

describe('draftAction submitting files that are not confirmed', () => {
  it('refuses to submit while the files answers are not confirmed', async () => {
    const unconfirmed = {
      form: { template: 'test-form', version: 1, files: { certified: false, files: {} } },
    };
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false, 1), metadata: unconfirmed });
    getFormTemplate.mockReturnValue(newWorkTemplate);
    const response = await post('step=2', { intent: 'submit' });
    expect(response).toEqual({ error: 'Confirm the files before you submit' });
    expect(submit).not.toHaveBeenCalled();
  });

  it('submits a draft whose files are confirmed', async () => {
    const confirmed = {
      form: { template: 'test-form', version: 1, files: { certified: true, files: {} } },
    };
    dbGetFormDraft.mockResolvedValue({ ...formDraft(false, 1), metadata: confirmed });
    getFormTemplate.mockReturnValue(newWorkTemplate);
    submit.mockResolvedValue({ ok: true });
    await post('step=2', { intent: 'submit' });
    expect(submit).toHaveBeenCalled();
  });
});
