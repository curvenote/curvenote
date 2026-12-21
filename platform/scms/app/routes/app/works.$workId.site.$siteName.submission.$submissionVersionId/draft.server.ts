import { redirect } from 'react-router';
import {
  answerAuthorLookup,
  isAuthorLookupIntent,
  sites,
  SiteContextWithUser,
  type Context,
} from '@curvenote/scms-server';
import {
  checksChoices,
  checksEditing,
  checksRows,
  error403,
  findFilesStep,
  furthestStepIndex,
  isLastStep,
  missingFunderError,
  parseStepIndex,
  postedAuthorMetadata,
  postedQuestionAnswers,
  postedStatements,
  postedWorkFields,
  readAcceptedStatements,
  readFilesAnswers,
  readKindChecks,
  readQuestionAnswers,
  resumeStepIndex,
  type DraftForm,
  type DraftFormStep,
  type StepCheck,
} from '@curvenote/scms-core';
import { readWorkFields } from '@curvenote/scms-core/server';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { extensions } from '../../../extensions/server';
import { draftHref } from './draftHref';
import {
  draftForm,
  handleUploadEdit,
  isUploadEditIntent,
  loadDraftUpload,
  nextStepIndex,
} from './newWorkDraft.server';
import { submitOnNewVersion } from './newVersionDraft.server';
import { saveDetailsStep } from './newWorkSteps.server';
import { OTHER_FILES_UPLOAD } from './otherFilesUpload';

type DraftParams = {
  workId: string;
  siteName: string;
  submissionVersionId: string;
};

type FormDraft = NonNullable<Awaited<ReturnType<typeof sites.submissions.drafts.dbGetFormDraft>>>;

async function userOwnsDraft(ctx: Context, draft: FormDraft): Promise<boolean> {
  return !!ctx.user && sites.submissions.drafts.userCanChangeDraft(ctx.user, draft.workId);
}

type DraftSite = NonNullable<Awaited<ReturnType<typeof sites.dbGetSite>>>;

async function loadChecks(template: DraftForm, site: DraftSite, draft: FormDraft) {
  const step = template.steps.find((each) => each.type === 'checks');
  if (!step) {
    return { checksRows: [], checksEditing: undefined };
  }
  const version = await sites.submissions.drafts.dbGetDraftWorkVersion(draft.work_version_id);
  const kind = site.submissionKinds.find(({ id }) => id === draft.submission.kind_id);
  return {
    checksRows: checksRows(readWorkFields(version), readKindChecks(kind?.checks)),
    checksEditing: {
      ...checksEditing(version),
      choices: checksChoices(step),
    },
  };
}

export async function loadDraft(ctx: Context, params: DraftParams, search: URLSearchParams) {
  const site = await sites.dbGetSite(params.siteName);
  if (!site) {
    return null;
  }
  const draft = await sites.submissions.drafts.dbGetFormDraft(site.id, params.submissionVersionId);
  if (!draft || draft.workId !== params.workId) {
    return null;
  }
  const workPath = `/app/works/${params.workId}`;
  if (!(await userOwnsDraft(ctx, draft))) {
    throw redirect(workPath);
  }
  const template = draftForm(ctx, draft);
  if (!template) {
    throw redirect(workPath);
  }
  const { collections, siteKinds } = await sites.submissions.drafts.dbGetCategorizeData(site.id);
  const workFiles = await sites.submissions.drafts.dbGetDraftWorkFiles(draft.work_version_id);
  const workChecks = await loadChecks(template, site, draft);
  const newWorkUpload = await loadDraftUpload(ctx, draft, template);
  const stepIndex =
    parseStepIndex(template, search) ?? resumeStepIndex(template, draft.metadata) ?? 0;
  const furthestStep = Math.max(furthestStepIndex(template, draft.metadata) ?? 0, stepIndex);
  return {
    mode: 'draft' as const,
    ...params,
    siteTitle: site.title ?? params.siteName,
    site: {
      title: site.title ?? params.siteName,
      description: site.description,
      metadata: site.metadata,
    },
    template,
    stepIndex,
    furthestStep,
    workVersionId: draft.work_version_id,
    collections,
    siteKinds,
    revision: draft.revision,
    choice: { collectionId: draft.submission.collection_id, kindId: draft.submission.kind_id },
    workFiles,
    filesAnswers: readFilesAnswers(draft.metadata),
    questionAnswers: readQuestionAnswers(draft.metadata),
    acceptedStatements: readAcceptedStatements(draft.metadata),
    ...workChecks,
    ...newWorkUpload,
    lane: sites.submissions.drafts.draftLane(draft),
  };
}

export type DraftLoaderData = NonNullable<Awaited<ReturnType<typeof loadDraft>>>;

const DraftIntentSchema = zfd.formData({
  intent: zfd.text(
    z.enum([
      'next',
      'save',
      'finish-later',
      'leave',
      'submit',
      'update-author-metadata',
      'update-title',
    ]),
  ),
});

const CategorizeFieldsSchema = zfd.formData({
  collectionId: zfd.text(z.string().optional()),
  kindId: zfd.text(z.string().optional()),
});

const FilesFieldsSchema = zfd
  .formData({
    certified: zfd.checkbox(),
    uploading: zfd.checkbox(),
    path: zfd.repeatable(z.array(z.string())),
    slot: zfd.repeatable(z.array(z.string())),
    label: zfd.repeatable(z.array(z.string())),
  })
  .refine(({ path, slot, label }) => slot.length === path.length && label.length === path.length)
  .transform(({ path, slot, label, certified, uploading }) => ({
    uploading,
    certified,
    rows: path.map((filePath, index) => ({
      path: filePath,
      slot: slot[index],
      label: label[index],
    })),
  }));

const TitleFieldSchema = zfd.formData({
  title: zfd.text(z.string().default('')),
});

const reloadPage: StepCheck = { ok: false, message: 'Reload the page and try again' };

async function saveDraftStep(
  siteCtx: SiteContextWithUser,
  step: DraftFormStep,
  submissionVersionId: string,
  form: FormData,
  { validate }: { validate: boolean },
): Promise<StepCheck> {
  switch (step.type) {
    case 'kind-and-collection': {
      const choice = CategorizeFieldsSchema.safeParse(form);
      if (!choice.success) {
        return reloadPage;
      }
      return sites.submissions.drafts.saveCategorize(siteCtx, {
        submissionVersionId,
        ...choice.data,
      });
    }
    case 'files': {
      const posted = FilesFieldsSchema.safeParse(form);
      if (!posted.success) {
        return reloadPage;
      }
      const { uploading, ...filesPosted } = posted.data;
      if (validate && uploading) {
        return { ok: false, message: 'Wait for your files to finish uploading' };
      }
      return sites.submissions.drafts.saveFiles(siteCtx, {
        submissionVersionId,
        step,
        posted: filesPosted,
        complete: validate,
        leftOutSlot: OTHER_FILES_UPLOAD.slot,
      });
    }
    case 'questions':
      return sites.submissions.drafts.saveQuestions(siteCtx, {
        submissionVersionId,
        step,
        posted: postedQuestionAnswers(step, form),
        complete: validate,
      });
    case 'statements':
      return sites.submissions.drafts.saveStatements(siteCtx, {
        submissionVersionId,
        step,
        posted: postedStatements(step, form),
        complete: validate,
      });
    case 'checks': {
      const missingFunder = missingFunderError(form);
      if (missingFunder) {
        return { ok: false, message: missingFunder };
      }
      return sites.submissions.drafts.saveWorkFields(siteCtx, {
        submissionVersionId,
        change: postedWorkFields(checksChoices(step), form),
      });
    }
    case 'preview':
      return { ok: true };
    case 'details':
      return saveDetailsStep(siteCtx, { submissionVersionId, form });
    default: {
      const unknownType: never = step;
      throw new Error(`No form step saves ${JSON.stringify(unknownType)}`);
    }
  }
}

async function saveAuthorMetadata(
  siteCtx: SiteContextWithUser,
  submissionVersionId: string,
  form: FormData,
) {
  const authorMetadata = postedAuthorMetadata(form);
  if (!authorMetadata) {
    return { error: { message: 'Reload the page and try again' } };
  }
  const saved = await sites.submissions.drafts.saveWorkFields(siteCtx, {
    submissionVersionId,
    change: { authorMetadata },
  });
  return saved.ok ? { ok: true } : { error: { message: saved.message } };
}

async function saveTitle(
  siteCtx: SiteContextWithUser,
  submissionVersionId: string,
  form: FormData,
) {
  const posted = TitleFieldSchema.safeParse(form);
  if (!posted.success) {
    return { error: { message: 'Reload the page and try again' } };
  }
  const saved = await sites.submissions.drafts.saveWorkFields(siteCtx, {
    submissionVersionId,
    change: { title: posted.data.title },
  });
  if (saved.ok) {
    return { ok: true };
  }
  return { error: { message: saved.message } };
}

function filesStepHref(params: DraftParams, template: DraftForm): string {
  const filesStep = findFilesStep(template);
  if (!filesStep) {
    return draftHref(params);
  }
  return draftHref(params, template.steps.indexOf(filesStep));
}

export async function draftAction(
  ctx: Context,
  params: DraftParams,
  search: URLSearchParams,
  form: FormData,
) {
  const site = await sites.dbGetSite(params.siteName);
  const draft =
    site && (await sites.submissions.drafts.dbGetFormDraft(site.id, params.submissionVersionId));
  if (!site || !draft) {
    throw redirect(`/app/works/${params.workId}`);
  }
  if (draft.workId !== params.workId || !(await userOwnsDraft(ctx, draft))) {
    throw error403('Only an owner of the work can change this draft');
  }
  const lookupIntent = form.get('intent');
  if (isAuthorLookupIntent(lookupIntent)) {
    return answerAuthorLookup(lookupIntent, form);
  }
  const siteCtx = new SiteContextWithUser(ctx, site);
  if (isUploadEditIntent(form.get('intent'))) {
    return handleUploadEdit(siteCtx, draft, form);
  }
  const parsed = DraftIntentSchema.safeParse(form);
  if (parsed.success && parsed.data.intent === 'update-author-metadata') {
    return saveAuthorMetadata(siteCtx, params.submissionVersionId, form);
  }
  if (parsed.success && parsed.data.intent === 'update-title') {
    return saveTitle(siteCtx, params.submissionVersionId, form);
  }
  const template = draftForm(ctx, draft);
  const stepIndex = template && parseStepIndex(template, search);
  if (!template || !parsed.success || stepIndex === undefined) {
    return { error: 'Reload the page and try again' };
  }
  const { intent } = parsed.data;
  const lane = sites.submissions.drafts.draftLane(draft);
  if (intent === 'submit' && lane === 'new-work') {
    return { error: 'Finish the Details step before you submit' };
  }
  if (intent === 'submit' && readFilesAnswers(draft.metadata)?.certified === false) {
    return { error: 'Confirm the files before you submit' };
  }
  if (intent === 'submit' && template.submitUnavailable) {
    return { error: template.submitUnavailable };
  }
  const lastStep = isLastStep(template, stepIndex);
  if (intent === 'next' && lastStep) {
    return { error: 'This is the last step' };
  }
  if (intent === 'submit' && !lastStep) {
    return { error: 'Go to the last step to submit' };
  }
  const saved = await saveDraftStep(
    siteCtx,
    template.steps[stepIndex],
    params.submissionVersionId,
    form,
    { validate: intent !== 'finish-later' && intent !== 'leave' },
  );
  if (!saved.ok) {
    return { error: saved.message };
  }
  const resumeAt =
    intent === 'next'
      ? nextStepIndex(ctx, draft, { step: template.steps[stepIndex], index: stepIndex })
      : stepIndex;
  if (intent !== 'submit') {
    const resumed = await sites.submissions.drafts.saveResumeStep(
      siteCtx,
      params.submissionVersionId,
      { index: resumeAt, version: template.version },
    );
    if (!resumed.ok) {
      return { error: resumed.message };
    }
  }
  if (intent === 'next' || intent === 'save') {
    return redirect(draftHref(params, resumeAt));
  }
  if (intent === 'leave') {
    return { ok: true };
  }
  if (intent === 'finish-later' && lane === 'new-work') {
    return redirect('/app/works');
  }
  if (intent === 'finish-later') {
    return redirect(`/app/works/${params.workId}`);
  }
  const submitDraft = () =>
    sites.submissions.drafts.submit(siteCtx, extensions, params.submissionVersionId);
  if (lane === 'new-version') {
    const sent = await submitOnNewVersion(siteCtx, draft, submitDraft);
    if (!sent.ok) {
      return { error: sent.message };
    }
    if (sent.backToFiles) {
      return redirect(filesStepHref(params, template));
    }
    return redirect(draftHref(params));
  }
  const submitted = await submitDraft();
  return submitted.ok ? redirect(draftHref(params)) : { error: submitted.message };
}
