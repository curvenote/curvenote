import { redirect } from 'react-router';
import { sites, SiteContextWithUser, type Context } from '@curvenote/scms-server';
import { getFormTemplate } from '@curvenote/scms-core';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { extensions } from '../../../extensions/client';

type DraftParams = {
  workId: string;
  siteName: string;
  submissionVersionId: string;
};

export async function loadDraft(ctx: Context, params: DraftParams) {
  const site = await sites.dbGetSite(params.siteName);
  if (!site) {
    return null;
  }
  const draft = await sites.submissions.drafts.dbGetFormDraft(site.id, params.submissionVersionId);
  if (!draft || draft.workId !== params.workId) {
    return null;
  }
  const workPath = `/app/works/${params.workId}`;
  if (!ctx.user || !(await sites.submissions.drafts.userCanChangeDraft(ctx.user, draft.workId))) {
    throw redirect(workPath);
  }
  const template = getFormTemplate(ctx.$config, extensions, draft.stamp.template);
  if (!template) {
    throw redirect(workPath);
  }
  const { collections, siteKinds } = await sites.submissions.drafts.dbGetCategorizeData(site.id);
  return {
    mode: 'draft' as const,
    ...params,
    siteTitle: site.title ?? params.siteName,
    template,
    collections,
    siteKinds,
    revision: draft.revision,
    choice: { collectionId: draft.submission.collection_id, kindId: draft.submission.kind_id },
  };
}

export type DraftLoaderData = NonNullable<Awaited<ReturnType<typeof loadDraft>>>;

const DraftActionSchema = zfd.formData({
  intent: zfd.text(z.enum(['finish-later', 'submit'])),
  collectionId: zfd.text(z.string().optional()),
  kindId: zfd.text(z.string().optional()),
});

export async function draftAction(ctx: Context, params: DraftParams, form: FormData) {
  const site = await sites.dbGetSite(params.siteName);
  if (!site) {
    throw redirect(`/app/works/${params.workId}`);
  }
  const parsed = DraftActionSchema.safeParse(form);
  if (!parsed.success) {
    return { error: 'Choose Submit or come back and finish this later' };
  }
  const { intent, ...choice } = parsed.data;
  const siteCtx = new SiteContextWithUser(ctx, site);
  const draftChoice = { submissionVersionId: params.submissionVersionId, ...choice };
  if (intent === 'finish-later') {
    const saved = await sites.submissions.drafts.saveCategorize(siteCtx, draftChoice);
    return saved.ok ? redirect(`/app/works/${params.workId}`) : { error: saved.message };
  }
  const submitted = await sites.submissions.drafts.submit(siteCtx, extensions, draftChoice);
  return submitted.ok
    ? redirect(
        `/app/works/${params.workId}/site/${params.siteName}/submission/${params.submissionVersionId}`,
      )
    : { error: submitted.message };
}
