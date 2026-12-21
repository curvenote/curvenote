import { error401, error403, error404, httpError } from '@curvenote/scms-core/server';
import { isSafeRouteParam, throwRedirectOr404 } from '../utils.server.js';
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import type { Context } from './context.server.js';
import { withContext } from './context.server.js';
import type { WorkAndVersionsDBO } from './loaders/works/get.server.js';
import {
  dbGetUserWorkRoles,
  dbGetWork,
  formatWorkDTO,
  getCanonicalOrLatestVersion,
} from './loaders/works/get.server.js';
import { userHasSiteScope, userHasWorkScope } from './scopes.helpers.server.js';
import { SiteContextWithUser } from './context.site.server.js';
import { dbGetSite, dbGetUserSiteRoles, type DBO as SiteDBO } from './loaders/sites/get.server.js';
import { dbGetSubmission, formatSubmissionDTO } from './loaders/sites/submissions/get.server.js';
import { formatSubmissionVersionDTO } from './loaders/sites/submissions/versions/get.server.js';
import type {
  AllTrackEvent,
  ClientExtension,
  EventOptions,
  JobRegistration,
} from '@curvenote/scms-core';
import { requireJobGrant } from './jobTokenContext.server.js';
import { isInactiveAccount } from './inactiveAccount.server.js';

type SubmissionAndVersionsDBO = Exclude<Awaited<ReturnType<typeof dbGetSubmission>>, null>;

export class SubmissionContext extends SiteContextWithUser {
  work: WorkAndVersionsDBO;
  submission: SubmissionAndVersionsDBO;

  constructor(
    ctx: Context,
    site: SiteDBO,
    work: WorkAndVersionsDBO,
    submission: SubmissionAndVersionsDBO,
  ) {
    super(ctx, site);
    this.work = work;
    this.submission = submission;
  }

  get workDTO() {
    const version = this.work.versions
      ? getCanonicalOrLatestVersion(this.work.versions)
      : undefined;
    return formatWorkDTO(this, this.work, version);
  }

  async submissionDTO(extensions: ClientExtension[]) {
    return formatSubmissionDTO(this, this.submission, extensions);
  }

  get submissionVersionDTO() {
    if (this.submission.versions.length === 0) return undefined;
    return formatSubmissionVersionDTO(this, {
      ...this.submission.versions[0],
      submission: this.submission,
    });
  }

  /**
   * Track an analytics event with submission context.
   * @param event - The event name to track
   * @param properties - Additional properties to include with the event
   */
  async trackEvent(
    event: AllTrackEvent,
    properties: Record<string, any> = {},
    opts: EventOptions = {},
  ): Promise<void> {
    const submissionProperties = {
      submissionId: this.submission.id,
      submissionKindId: this.submission.kind.id,
      submissionKindName: this.submission.kind.name,
      submissionCollectionId: this.submission.collection.id,
      submissionCollectionName: this.submission.collection.name,
      submissionVersionId: this.submissionVersionDTO?.id,
      submissionVersionStatus: this.submissionVersionDTO?.status,
      workId: this.work.id,
      workKey: this.work.key,
      workVersionId: this.workDTO.version_id,
      workVersionCdn: this.workDTO.cdn,
      workVersionCdnKey: this.workDTO.cdn_key,
      title: this.workDTO.title,
      description: this.workDTO.description,
      date: this.workDTO.date,
      doi: this.workDTO.doi,
      ...properties,
    };
    await super.trackEvent(event, submissionProperties, opts);
  }
}

/**
 * @deprecated Usage of this function should be replaced by new app/api specific submission contexts
 *
 * This context calls withContext to verify Authorization headers and tokens.
 *
 * Then, it checks that the submission exists and the user has access to the submission under
 * the specified scopes on either the site or the work. The submission and work are then added
 * to the context for subsequent access.
 */
export async function withScopedSubmissionContext<
  T extends LoaderFunctionArgs | ActionFunctionArgs,
>(args: T, scopes: string[]): Promise<SubmissionContext> {
  const ctx = await withContext(args);

  if (!ctx.user) throw error401();
  if (isInactiveAccount(ctx.user)) throw error401();

  const { siteName, submissionId } = args.params;
  if (!siteName) throw httpError(400, 'Missing site name');
  if (!submissionId) throw httpError(400, 'Missing submission ID');
  if (!isSafeRouteParam(siteName) || !isSafeRouteParam(submissionId)) throw error404();

  const site = await dbGetSite(siteName);
  const submission = await dbGetSubmission({ id: submissionId });
  if (!site || !site.metadata || !submission) throw error404();
  // URL site must own the submission — checked before scopes so a cross-site request
  // cannot learn whether the submission exists
  if (submission.site_id !== site.id) throw error404();

  // TODO: add work to submission and validate
  const workId = submission.work_id ?? submission.versions[0]?.work_version?.work_id;
  let userAccess = false;

  // Determine if user has access to the submission from the work.
  // This is only possible for public, unrestricted sites.
  if (!site.private && !site.restricted) {
    const workRoles = await dbGetUserWorkRoles(ctx.user.id, workId);
    const user = { ...ctx.user, work_roles: workRoles };
    userAccess = !!scopes.find((scope) => userHasWorkScope(user, scope, workId));
  }

  // Determine if user has access to the submission from the site.
  if (!userAccess) {
    const siteRoles = await dbGetUserSiteRoles(ctx.user.id, site.id);
    const user = { ...ctx.user, site_roles: siteRoles };
    userAccess = !!scopes.find((scope) => userHasSiteScope(user, scope, site.id));
  }

  if (!userAccess) {
    console.warn(
      'withSecureSubmissionContext',
      args.request.url,
      'user does not have a correct scope on the submission',
      scopes,
    );
    throw error403();
  }
  const work = await dbGetWork(workId);
  // Work does not exist
  if (!work) throw error404();

  return new SubmissionContext(ctx, site, work, submission);
}

/**
 * @deprecated Usage of this function should be replaced by new api specific submission context
 */
export async function withCurvenoteSubmissionContext<
  T extends LoaderFunctionArgs | ActionFunctionArgs,
>(args: T, scopes: string[]): Promise<SubmissionContext> {
  const ctx = await withScopedSubmissionContext<T>(args, scopes);
  if (!ctx.authorized.curvenote) throw error401();
  return ctx;
}

/**
 * Context wrapper for /app/sites/{siteName}/submissions endpoints in the Remix app
 *
 * Validates the user is defined and has correctly scoped access to the submission, either
 * via the site or the work.
 */
export async function withAppSubmissionContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  scopes: string[],
  opts: { redirectTo?: string; redirect?: boolean } = { redirectTo: '/app' },
): Promise<SubmissionContext> {
  const ctx = await withContext(args);

  const { siteName, submissionId } = args.params;
  if (!siteName) throw httpError(400, 'Missing site name');
  if (!submissionId) throw httpError(400, 'Missing submission ID');
  if (!isSafeRouteParam(siteName) || !isSafeRouteParam(submissionId))
    throw throwRedirectOr404(opts);
  if (!ctx.user) throw error401();
  if (isInactiveAccount(ctx.user)) throw error401();
  const site = await dbGetSite(siteName);
  const submission = await dbGetSubmission({ id: submissionId });
  if (!site || !site.metadata || !submission) throw throwRedirectOr404(opts);
  // URL site must own the submission
  if (submission.site_id !== site.id) throw throwRedirectOr404(opts);
  const workId = submission.work_id ?? submission.versions[0]?.work_version?.work_id;
  let userAccess = false;
  // Determine if user has access to the submission from the work.
  // This is only possible for public, unrestricted sites.
  if (!site.private && !site.restricted) {
    userAccess = !!scopes.find((scope) => userHasWorkScope(ctx.user, scope, workId));
  }
  // Determine if user has access to the submission from the site.
  if (!userAccess) {
    userAccess = !!scopes.find((scope) => userHasSiteScope(ctx.user, scope, site.id));
  }
  if (!userAccess) throw throwRedirectOr404(opts);
  const work = await dbGetWork(workId);
  // Work does not exist
  if (!work) throw throwRedirectOr404(opts);
  const submissionCtx = new SubmissionContext(ctx, site, work, submission);

  return submissionCtx;
}

/**
 * The site, the submission in that site and its work, for a context whose credential is a job's
 * (a legacy handshake or a job token): 404 when any is missing or the submission is another
 * site's, so a token cannot build a context across sites.
 */
async function workerSubmissionContext(
  ctx: Context,
  siteName: string,
  submissionId: string,
): Promise<SubmissionContext> {
  if (!isSafeRouteParam(siteName) || !isSafeRouteParam(submissionId)) throw error404();
  const site = await dbGetSite(siteName);
  const submission = await dbGetSubmission({ id: submissionId });
  if (!site || !site.metadata || !submission) throw error404();
  // URL site must own the submission — prevents cross-site context via handshake
  if (submission.site_id !== site.id) throw error404();

  const workId = submission.work_id ?? submission.versions[0]?.work_version?.work_id;
  const work = await dbGetWork(workId);
  if (!work) throw error404();

  return new SubmissionContext(ctx, site, work, submission);
}

/**
 * Context wrapper for /v1/sites/{siteName}/submissions endpoints in the api
 *
 * Validates the user is defined and has correctly scoped access to the submission, either
 * via the site or the work.
 *
 * When `allowHandshake` is true, a valid job handshake token may act without site scopes
 * (same pattern as `withAPISiteContext`) so workers can call status callbacks.
 *
 * With the job token opt-in, a scoped job token builds the same context, with no user,
 * when it holds `jobScope` on the submission the URL names. The grant is decided before the site
 * or the submission is looked up (a bare 403, the same whether the submission exists); a route
 * that names no `jobScope` gives a job token nothing. `extensionJobs` lets an extension's job
 * types verify (their token profiles).
 */
export async function withAPISubmissionContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  scopes: string[],
  opts?: {
    allowHandshake?: boolean;
    allowJobToken?: boolean;
    jobScope?: string;
    extensionJobs?: JobRegistration[];
  },
): Promise<SubmissionContext> {
  // Only resolve context here when a job's shortcut is possible — otherwise
  // withAppSubmissionContext would call withContext a second time (JWT + DB + provision).
  if (opts?.allowHandshake || opts?.allowJobToken) {
    const ctx = await withContext(args, {
      allowJobHandshake: !!opts.allowHandshake,
      allowJobToken: !!opts.allowJobToken,
      extensionJobs: opts.extensionJobs,
    });
    if (ctx.authorized.job || ctx.authorized.handshake) {
      const { siteName, submissionId } = args.params;
      if (!siteName) throw httpError(400, 'Missing site name');
      if (!submissionId) throw httpError(400, 'Missing submission ID');
      if (ctx.authorized.job) {
        // The token's grant decides before anything is looked up
        if (!opts.jobScope) throw error403();
        requireJobGrant(ctx, opts.jobScope, { kind: 'submission', id: submissionId });
      }
      return workerSubmissionContext(ctx, siteName, submissionId);
    }
  }

  const submissionCtx = await withAppSubmissionContext(args, scopes, { redirect: false });
  if (!submissionCtx.authorized.curvenote) throw error401();
  return submissionCtx;
}
