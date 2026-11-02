import { redirect } from 'react-router';
import { sites, SiteContextWithUser, type Context } from '@curvenote/scms-server';
import {
  error403,
  getFormTemplate,
  isLastStep,
  parseStepIndex,
  postedQuestionAnswers,
  postedStatements,
  readAcceptedStatements,
  readFilesAnswers,
  readQuestionAnswers,
  type FormStep,
  type StepCheck,
} from '@curvenote/scms-core';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { extensions } from '../../../extensions/client';
import { draftHref } from './draftHref';

type DraftParams = {
  workId: string;
  siteName: string;
  submissionVersionId: string;
};

type FormDraft = NonNullable<Awaited<ReturnType<typeof sites.submissions.drafts.dbGetFormDraft>>>;

async function userOwnsDraft(ctx: Context, draft: FormDraft): Promise<boolean> {
  return !!ctx.user && sites.submissions.drafts.userCanChangeDraft(ctx.user, draft.workId);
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
  const template = getFormTemplate(ctx.$config, extensions, draft.stamp.template);
  if (!template) {
    throw redirect(workPath);
  }
  const { collections, siteKinds } = await sites.submissions.drafts.dbGetCategorizeData(site.id);
  const workFiles = await sites.submissions.drafts.dbGetDraftWorkFiles(draft.work_version_id);
  return {
    mode: 'draft' as const,
    ...params,
    siteTitle: site.title ?? params.siteName,
    template,
    stepIndex: parseStepIndex(template, search) ?? 0,
    workVersionId: draft.work_version_id,
    collections,
    siteKinds,
    revision: draft.revision,
    choice: { collectionId: draft.submission.collection_id, kindId: draft.submission.kind_id },
    workFiles,
    filesAnswers: readFilesAnswers(draft.metadata),
    questionAnswers: readQuestionAnswers(draft.metadata),
    acceptedStatements: readAcceptedStatements(draft.metadata),
  };
}

export type DraftLoaderData = NonNullable<Awaited<ReturnType<typeof loadDraft>>>;

const DraftIntentSchema = zfd.formData({
  intent: zfd.text(z.enum(['next', 'finish-later', 'submit'])),
});

const CategorizeFieldsSchema = zfd.formData({
  collectionId: zfd.text(z.string().optional()),
  kindId: zfd.text(z.string().optional()),
});

const FilesFieldsSchema = zfd
  .formData({
    certified: zfd.checkbox(),
    path: zfd.repeatable(z.array(z.string())),
    slot: zfd.repeatable(z.array(z.string())),
    label: zfd.repeatable(z.array(z.string())),
  })
  .refine(({ path, slot, label }) => slot.length === path.length && label.length === path.length)
  .transform(({ path, slot, label, certified }) => ({
    certified,
    rows: path.map((filePath, index) => ({
      path: filePath,
      slot: slot[index],
      label: label[index],
    })),
  }));

const reloadPage: StepCheck = { ok: false, message: 'Reload the page and try again' };

async function saveDraftStep(
  siteCtx: SiteContextWithUser,
  step: FormStep,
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
      return sites.submissions.drafts.saveFiles(siteCtx, {
        submissionVersionId,
        step,
        posted: posted.data,
        complete: validate,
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
    case 'preview':
      return { ok: true };
    default: {
      const unknownType: never = step;
      throw new Error(`No form step saves ${JSON.stringify(unknownType)}`);
    }
  }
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
  const template = getFormTemplate(ctx.$config, extensions, draft.stamp.template);
  const parsed = DraftIntentSchema.safeParse(form);
  const stepIndex = template && parseStepIndex(template, search);
  if (!template || !parsed.success || stepIndex === undefined) {
    return { error: 'Reload the page and try again' };
  }
  const { intent } = parsed.data;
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
  const siteCtx = new SiteContextWithUser(ctx, site);
  const saved = await saveDraftStep(
    siteCtx,
    template.steps[stepIndex],
    params.submissionVersionId,
    form,
    { validate: intent !== 'finish-later' },
  );
  if (!saved.ok) {
    return { error: saved.message };
  }
  if (intent === 'next') {
    return redirect(draftHref(params, stepIndex + 1));
  }
  if (intent === 'finish-later') {
    return redirect(`/app/works/${params.workId}`);
  }
  const submitted = await sites.submissions.drafts.submit(
    siteCtx,
    extensions,
    params.submissionVersionId,
  );
  return submitted.ok ? redirect(draftHref(params)) : { error: submitted.message };
}
