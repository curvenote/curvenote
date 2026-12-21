import type { TagDTO } from '@curvenote/common';
import { getAllExtensionCheckServices, hiddenCheckServiceIds, scopes } from '@curvenote/scms-core';
import type { Context, TimelineCheckServiceRunRow, Workflow } from '@curvenote/scms-core';
import {
  canOverrideLiveDoiLock,
  createPreviewToken,
  getAppExtensions,
  getConfiguredWorkflow,
  resolveWorkVersionCdnMedia,
  sites,
  userHasScope,
  userHasSiteScope,
  userHasWorkScope,
  type SiteContext,
  type WorkVersionCdnMedia,
} from '@curvenote/scms-server';
import { loadDoiReadiness } from '../../backend/deposit/readiness.server.js';
import {
  dbGetSubmissionCheckServiceRunsByWorkVersionIds,
  dbGetSiteAppData,
  dbListMagicLinksForSubmission,
  dbListSiteKinds,
  dbListSubmissionSlugRows,
  dbLoadSubmissionDetail,
  dbShouldPollSubmissionVersions,
} from './db.server.js';
import {
  formatSubmissionDetailSiteContext,
  formatSubmissionDetailSubmission,
  formatSubmissionEditorCollections,
  formatSubmissionEditorKinds,
} from './detail.format.server.js';
import {
  doiRegistrationAccess,
  doiRowState,
  kindWithoutDois,
  liveDoiLock,
  loadDoiRegistrationView,
} from './doiRegistration.server.js';
import type {
  DoiRowState,
  MagicLinkWithAccessCount,
  SiteWithAppData,
  SubmissionDetailSiteContext,
  SubmissionDetailSlugRow,
  SubmissionDetailSubmission,
  SubmissionDetailVersion,
  SubmissionEditorCollection,
  SubmissionEditorKind,
} from './types.js';

export type SubmissionDetailPageData = {
  user: Context['user'];
  userScopes: string[];
  site: SubmissionDetailSiteContext;
  siteWithAppData: SiteWithAppData;
  submission: SubmissionDetailSubmission;
  submissionVersions: SubmissionDetailVersion[];
  signature: string;
  slugs: SubmissionDetailSlugRow[];
  collections: SubmissionEditorCollection[];
  siteKinds: SubmissionEditorKind[];
  workflow: Workflow;
  poll: boolean;
  activeVersion: SubmissionDetailVersion;
  activeVersionNumber: number;
  magicLinks: MagicLinkWithAccessCount[];
  checkServiceRunsByWorkVersionId: Record<string, TimelineCheckServiceRunRow[]>;
  /** Check services this user may not see: the page leaves them out of its timeline. */
  hiddenCheckServiceIds: string[];
  /** Active work version CDN config.json (null when no CDN). */
  activeVersionCdnConfig: WorkVersionCdnMedia['cdnConfig'];
  siteTags: TagDTO[];
  /**
   * What the DOI row shows. Registration needs site:doi:read and the per-user DOI preview flag, and
   * the Register flow also a public Site; without them the row only ever shows the DOI.
   */
  doiRow: DoiRowState;
  /** Whether the viewer may register or retry a DOI: site.doi.register plus the feature flag, on a public Site. */
  canRegisterDoi: boolean;
  /** The DOI row offers Register, but the submission's kind doesn't get DOIs. */
  kindWithoutDois: boolean;
  unpublishLocked: boolean;
  liveDoi: string | null;
};

export async function loadSubmissionDetailPage(
  ctx: SiteContext,
  siteName: string,
  submissionId: string,
): Promise<SubmissionDetailPageData | null> {
  const loaded = await dbLoadSubmissionDetail(ctx, submissionId);
  if (loaded == null) {
    return null;
  }

  const canSeeDoi =
    userHasSiteScope(ctx.user, scopes.site.doi.read, ctx.site.id) &&
    userHasScope(ctx.user, scopes.app.sites.doi.feature);
  const site = formatSubmissionDetailSiteContext(ctx);
  const { submission, versions: submissionVersions } = formatSubmissionDetailSubmission(
    ctx,
    loaded.submission,
    { canSeeDoi },
  );
  const collections = formatSubmissionEditorCollections(loaded.collections);

  const signature = createPreviewToken(
    submissionId,
    ctx.$config.api.previewIssuer,
    ctx.$config.api.previewSigningSecret,
  );

  const doiAccess = doiRegistrationAccess({
    canSeeDoi,
    canRegister: userHasSiteScope(ctx.user, scopes.site.doi.register, ctx.site.id),
    sitePrivate: ctx.site.private,
  });

  const canEnableKind =
    doiAccess.canRegister && userHasSiteScope(ctx.user, scopes.site.doi.configure, ctx.site.id);

  // Check runs belong to the work: only people with rights on the work see them here (its authors,
  // a system admin), never someone who only administers the site
  const checkedWorkVersionIds = loaded.submission.versions
    .filter(({ work_version }) =>
      userHasWorkScope(ctx.user, scopes.work.id.checks.read, work_version.work_id),
    )
    .map(({ work_version }) => work_version.id);
  const hiddenCheckKinds = hiddenCheckServiceIds(
    getAllExtensionCheckServices(getAppExtensions()),
    (s) => userHasScope(ctx.user, s),
  );
  const [
    siteWithAppData,
    slugs,
    poll,
    magicLinks,
    checkServiceRunsByWorkVersionId,
    siteTags,
    doiRegistration,
    siteKindRows,
  ] = await Promise.all([
    dbGetSiteAppData(siteName),
    dbListSubmissionSlugRows(submissionId),
    dbShouldPollSubmissionVersions(
      ctx.site.id,
      submissionVersions.map((v) => v.id),
    ),
    dbListMagicLinksForSubmission(ctx.site.name, submissionId),
    dbGetSubmissionCheckServiceRunsByWorkVersionIds(
      checkedWorkVersionIds,
      // Runs of checks this user may not see (`ExtensionCheckService.scopes`) stay on the server
      { excludeKinds: hiddenCheckKinds },
    ),
    sites.tags.dbListSiteTags(ctx.site.id),
    canSeeDoi ? loadDoiRegistrationView(ctx.site.id, submissionId) : null,
    dbListSiteKinds(ctx.site.id),
  ]);

  if (!siteWithAppData) {
    return null;
  }

  const workflow = getConfiguredWorkflow(ctx, submission.collection.workflow);

  let activeVersionIndex = submissionVersions.findIndex(
    (version) => version.id === submission.active_version_id,
  );
  if (activeVersionIndex === -1) activeVersionIndex = 0;
  const activeVersionNumber = submissionVersions.length - activeVersionIndex;
  const activeVersion = submissionVersions[activeVersionIndex];

  const rawActiveVersion =
    loaded.submission.versions.find((version) => version.id === activeVersion.id) ??
    loaded.submission.versions[0];
  const [{ cdnConfig: activeVersionCdnConfig }, liveDoi] = await Promise.all([
    resolveWorkVersionCdnMedia(ctx, siteName, rawActiveVersion.work_version),
    sites.submissions.dbGetSubmissionVersionLiveDoi(activeVersion.id),
  ]);

  if (!ctx.user) {
    return null;
  }

  const doiRow = doiRowState({
    doi: activeVersion.site_work.doi,
    registration: doiRegistration,
    startReadiness: doiAccess.offered
      ? () => loadDoiReadiness(ctx, submissionId, workflow, { canEnableKind })
      : null,
  });

  return {
    user: ctx.user,
    userScopes: ctx.scopes,
    site,
    siteWithAppData,
    submission,
    submissionVersions,
    signature,
    slugs,
    collections,
    siteKinds: formatSubmissionEditorKinds(siteKindRows),
    workflow,
    poll,
    activeVersion,
    activeVersionNumber,
    magicLinks,
    checkServiceRunsByWorkVersionId,
    hiddenCheckServiceIds: hiddenCheckKinds,
    activeVersionCdnConfig,
    siteTags,
    doiRow,
    canRegisterDoi: doiAccess.canRegister,
    kindWithoutDois: kindWithoutDois({
      row: doiRow,
      doiSetupStatus: loaded.submission.site.doiConfig?.status ?? null,
      kindDoiContentType: loaded.submission.kind.doi_content_type,
    }),
    ...liveDoiLock({
      liveDoi,
      canSeeDoi,
      canOverrideDoiLock: canOverrideLiveDoiLock(ctx.user),
    }),
  };
}
