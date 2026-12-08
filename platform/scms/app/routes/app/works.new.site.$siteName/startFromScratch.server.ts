import { Prisma } from '@curvenote/scms-db';
import {
  dbCreateDraftFileWork,
  getPrismaClient,
  scopeHolderFor,
  metadataForNewDraftFileWorkVersion,
  SiteContextWithUser,
  sites,
  trackWorkCreated,
  userCanSubmitToSite,
  type SecureContext,
} from '@curvenote/scms-server';
import {
  canStartFromUpload,
  defaultCategorizeChoice,
  draftSubmissionPath,
  getAllRegisteredWorkCreateOptions,
  getEnabledExtensionConfigs,
  getExtensionWorkCreateOptions,
  getSiteFormTemplate,
  siteSubmissionStartPath,
  type FormTemplate,
  type WorkCreateOption,
} from '@curvenote/scms-core';
import { extensions } from '../../../extensions/server';
import {
  draftInProgressRow,
  draftsInProgress,
  isUntouchedStart,
  openDraftPath,
  type DraftInProgress,
} from './draftsInProgress.server';

type StartRefusal = { ok: false; status: 403 | 404 | 409; message: string };

type Start = { ok: true; option: WorkCreateOption; site: sites.DBO; template: FormTemplate };

type StartResult = { ok: true; path: string } | StartRefusal;

export type StartIntent = 'start' | 'start-new';

class NotTakingUploads extends Error {}

function refusal(status: StartRefusal['status'], message: string): StartRefusal {
  return { ok: false, status, message };
}

function notTakingUploads(site: sites.DBO): StartRefusal {
  return refusal(
    409,
    `${site.title ?? site.name} is not taking submissions from an upload right now`,
  );
}

function isAvailable(ctx: SecureContext, option: WorkCreateOption): boolean {
  const available = getExtensionWorkCreateOptions(
    getEnabledExtensionConfigs(ctx.$config),
    extensions,
    scopeHolderFor(ctx.user),
  );
  return available.some(
    ({ id, extensionId }) => id === option.id && extensionId === option.extensionId,
  );
}

async function hasOpenCategory(siteId: string): Promise<boolean> {
  const { collections, siteKinds } = await sites.submissions.drafts.dbGetCategorizeData(siteId);
  return defaultCategorizeChoice(collections, siteKinds) !== undefined;
}

async function checkStart(ctx: SecureContext, siteName: string): Promise<Start | StartRefusal> {
  const option = getAllRegisteredWorkCreateOptions(extensions).find(
    ({ startPath }) => startPath === siteSubmissionStartPath(siteName),
  );
  if (!option) {
    return refusal(404, "This site doesn't start new works from an upload");
  }
  if (!isAvailable(ctx, option)) {
    return refusal(403, `The "${option.label}" create flow is not available.`);
  }
  const site = await sites.dbGetSite(siteName);
  if (!site) {
    return refusal(404, 'Site not found');
  }
  if (!userCanSubmitToSite(ctx.user, site, extensions)) {
    return refusal(403, 'You do not have permission to submit to this site');
  }
  const template = getSiteFormTemplate(ctx.$config, extensions, siteName);
  if (!template || !canStartFromUpload(template)) {
    return notTakingUploads(site);
  }
  const open = await hasOpenCategory(site.id);
  if (!open) {
    return notTakingUploads(site);
  }
  return { ok: true, option, site, template };
}

function siteStartLockKey(userId: string, siteId: string): string {
  return `site-start:${userId}:${siteId}`;
}

type CreatedWork = Awaited<ReturnType<typeof dbCreateDraftFileWork>>;

type Started = { path: string; created?: CreatedWork };

async function createStart(
  ctx: SecureContext,
  { option, site, template }: Start,
  tx: Prisma.TransactionClient,
): Promise<Started> {
  const metadata = { ...metadataForNewDraftFileWorkVersion(), [option.metadataKey]: {} };
  const work = await dbCreateDraftFileWork(ctx, option.id, [], metadata, tx);
  const siteCtx = new SiteContextWithUser(ctx, site);
  const draft = await sites.submissions.drafts.create(siteCtx, work.versions[0].id, template, tx);
  if (!draft) {
    throw new NotTakingUploads();
  }
  const address = { workId: work.id, siteName: site.name, submissionVersionId: draft.id };
  return { path: draftSubmissionPath(address), created: work };
}

type StartDraftArgs = { start: Start; intent: StartIntent };

async function startDraft(
  ctx: SecureContext,
  { start, intent }: StartDraftArgs,
  tx: Prisma.TransactionClient,
): Promise<Started> {
  const { site } = start;
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${siteStartLockKey(ctx.user.id, site.id)}))`,
  );
  const drafts = await sites.submissions.drafts.dbGetUserDraftsOnSite(tx, site.id, ctx.user.id);
  if (intent === 'start') {
    const inProgress = await draftsInProgress(ctx, drafts);
    if (inProgress.length > 0) {
      return { path: siteSubmissionStartPath(site.name) };
    }
  }
  const untouched = drafts.find(isUntouchedStart);
  if (untouched) {
    return { path: openDraftPath(site.name, untouched) };
  }
  return createStart(ctx, start, tx);
}

export async function listDraftsInProgress(
  ctx: SecureContext,
  siteName: string,
): Promise<DraftInProgress[]> {
  const start = await checkStart(ctx, siteName);
  if (!start.ok) {
    return [];
  }
  const prisma = await getPrismaClient();
  const drafts = await sites.submissions.drafts.dbGetUserDraftsOnSite(
    prisma,
    start.site.id,
    ctx.user.id,
  );
  const inProgress = await draftsInProgress(ctx, drafts);
  return inProgress.map((openable) =>
    draftInProgressRow({ siteName: start.site.name, ...openable }),
  );
}

export async function startFromScratch(
  ctx: SecureContext,
  siteName: string,
  intent: StartIntent,
): Promise<StartResult> {
  const start = await checkStart(ctx, siteName);
  if (!start.ok) {
    return start;
  }
  const prisma = await getPrismaClient();
  let started: Started;
  try {
    started = await prisma.$transaction((tx) => startDraft(ctx, { start, intent }, tx));
  } catch (error) {
    if (error instanceof NotTakingUploads) {
      return notTakingUploads(start.site);
    }
    throw error;
  }
  if (started.created) {
    await trackWorkCreated(ctx, started.created, start.option.id);
  }
  return { ok: true, path: started.path };
}
