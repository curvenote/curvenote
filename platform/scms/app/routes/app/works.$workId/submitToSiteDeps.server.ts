import type { Prisma } from '@curvenote/scms-db';
import { sites as siteLoaders, type SiteContextWithUser } from '@curvenote/scms-server';
import { extensions as serverExtensions } from '../../../extensions/server';
import {
  siteCategorizeChoice,
  SubmitToSiteConfigError,
  type CategorizeSite,
  type SubmitWorkVersionToSiteDeps,
} from './submitToSite.server';

type SubmitToSiteDepsArgs = {
  siteCtx: SiteContextWithUser;
  site: CategorizeSite;
  tx: Prisma.TransactionClient;
  workVersionId: string;
  pendingNotifications: Array<() => Promise<void>>;
};

function noOpenCollection() {
  return new SubmitToSiteConfigError(
    'Selected site has no open collection that accepts a submission kind',
  );
}

export function submitToSiteDeps({
  siteCtx,
  site,
  tx,
  workVersionId,
  pendingNotifications,
}: SubmitToSiteDepsArgs): SubmitWorkVersionToSiteDeps {
  return {
    createDraftOnSubmission: (submissionId, form) =>
      siteLoaders.submissions.drafts.createOnSubmission(
        siteCtx,
        submissionId,
        workVersionId,
        form,
        tx,
      ),
    createSubmissionVersion: async (submissionId) => {
      const created = await siteLoaders.submissions.versions.create(
        siteCtx,
        serverExtensions,
        submissionId,
        workVersionId,
        undefined,
        undefined,
        undefined,
        tx,
      );
      if ('dbo' in created && created.dbo) {
        pendingNotifications.push(() =>
          siteLoaders.submissions.versions.notifySubmissionVersionCreated(siteCtx, created.dbo),
        );
      }
      return { id: created.id };
    },
    createSubmission: async () => {
      const choice = siteCategorizeChoice(site);
      if (!choice) {
        throw noOpenCollection();
      }
      const created = await siteLoaders.submissions.createReturningVersion(
        siteCtx,
        serverExtensions,
        workVersionId,
        choice.kindId,
        false,
        undefined,
        choice.collectionId,
        undefined,
        undefined,
        tx,
      );
      if ('submission' in created && created.submission) {
        pendingNotifications.push(() =>
          siteLoaders.submissions.notifyNewSubmissionCreated(siteCtx, created.submission, false),
        );
      }
      return { id: created.id };
    },
    createDraft: async (form) => {
      const draft = await siteLoaders.submissions.drafts.create(siteCtx, workVersionId, form, tx);
      if (!draft) {
        throw noOpenCollection();
      }
      return draft;
    },
    reopenDraft: (submissionVersionId) =>
      siteLoaders.submissions.drafts.reopen(tx, submissionVersionId, workVersionId),
  };
}
