import type { Route } from './+types/route';
import { redirect } from 'react-router';
import { sites, withSecureWorkContext } from '@curvenote/scms-server';
import { draftSubmissionPath, error404, isSafeSlug, scopes } from '@curvenote/scms-core';

async function findDraft(siteName: string, workVersionId: string) {
  const site = await sites.dbGetSite(siteName);
  if (!site) {
    return null;
  }
  return sites.submissions.drafts.dbGetDraftOnWorkVersion(site.id, workVersionId);
}

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withSecureWorkContext(args, [scopes.work.id.read]);
  const { workId, siteName, workVersionId } = args.params;
  // A malformed site name can't match a row and invalid bytes (e.g. %00) crash Postgres
  if (!siteName || !isSafeSlug(siteName)) throw error404();
  if (!ctx.work.versions?.some(({ id }) => id === workVersionId)) {
    throw error404();
  }
  const draft = await findDraft(siteName, workVersionId);
  if (!draft) {
    return redirect(`/app/works/${workId}/upload/${workVersionId}`);
  }
  const { submissionVersionId } = draft;
  return redirect(draftSubmissionPath({ workId, siteName, submissionVersionId }));
}
