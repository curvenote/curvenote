import type { MyUserDBO, UserWithRolesDBO } from './db.types.js';
import {
  error401,
  error404,
  httpError,
  withApiBaseUrl,
  withBaseUrl,
  system,
  app,
  sanitizeStringReplacements,
  emailAssetsUrl,
} from '@curvenote/scms-core/server';
import type {
  Context as ContextType,
  JobRegistration,
  JobTokenClaims,
  DefaultEmailProps,
  ResendEventType,
  AllTrackEvent,
  EventOptions,
  ExtensionEmailTemplate,
} from '@curvenote/scms-core';
import { redirect } from 'react-router';
import type { ActionFunctionArgs, LoaderFunctionArgs, SessionStorage } from 'react-router';
import { decodeTokenPayload } from './jwt.context.server.js';
import type {
  CurvenoteTokenClaims,
  HandshakeTokenClaims,
  PreviewTokenClaims,
} from './jwt.context.server.js';
import { getSystemRoleScopeConfig } from './roles.server.js';
import {
  allowedSystemRoleScopes,
  userHasScope,
  getUserScopesSet,
  userHasScopes,
} from './scopes.helpers.server.js';
import { anyAuthzEnforceScopes, authzShadowMode, noteAuthzRequest } from './authz/shadow.server.js';
import { primeAnonScopes } from './authz/anonScopes.server.js';
import type { JobPrincipal } from './authz/types.js';
import { peekTokenType, verifyJobToken } from './machine-tokens/verify.server.js';
import { loadMachineTokenKeys } from './machine-tokens/keys.server.js';
import { profileFor } from './jobs/profiles/registry.js';
import { dbJobTokenLookup } from './jobs/profiles/tokenVersion.server.js';
import { verifyPreviewToken } from './sign.previews.server.js';
import { verifyHandshakeToken } from './sign.handshake.server.js';
import {
  isJobHandshakeClaims,
  refuseHandshakeGuardViolation,
  reportHandshakeGuardViolation,
} from './handshake-guard.server.js';
import type { ModifyUrl } from './loaders/types.js';
import { getConfig } from '../app-config.server.js';
import { sessionStorageFactory, type Session } from '../session.server.js';
import { validateSessionJWT } from './loaders/tokens/session.server.js';
import { isInactiveAccount } from './inactiveAccount.server.js';
import { throwOnMinimumCurvenoteClientVersion } from './minimumClient.server.js';
import type { AppAuthenticator } from '../modules/auth/auth.server.js';
import { authenticatorFactory } from '../modules/auth/auth.server.js';
import { provisionNewUserFromEditorAPI } from '../modules/auth/common.server.js';
import { isSafeRouteParam, throwRedirectOr401, throwRedirectOr403 } from '../utils.server.js';
import type { SlackMessage } from './services/slack.server.js';
import { $sendSlackNotification } from './services/slack.server.js';
import type { Resend } from 'resend';
import type { TemplatedResendEmail } from './services/emails/resend.server.js';
import { $sendEmail, $sendEmailBatch, getResend } from './services/emails/resend.server.js';
import { createUnsubscribeToken } from './sign.tokens.server.js';
import { dbGetUnsubscribedEmail } from './loaders/unsubscribe.js';
import {
  addSegmentAnalytics,
  AnalyticsContext,
  type SegmentIdentifyUser,
} from './services/analytics/segment.server.js';
import { shouldSuppressTrackEventForDataFetch } from './services/analytics/suppress-for-data-fetch.server.js';
import { getPrismaClient } from './prisma.server.js';

/**
 * The job's owner's account flags, for the handshake owner check: one query joining the job to
 * its owner. Null when no such job exists.
 */
async function prismaJobOwnerFlags(jobId: string) {
  const prisma = await getPrismaClient();
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      invoked_by: { select: { disabled: true, pending: true, ready_for_approval: true } },
    },
  });
}

/**
 * Look up user by curvenote userId
 *
 * @param id
 * @returns
 */
export async function getUserById(id: string): Promise<UserWithRolesDBO | null> {
  const prisma = await getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      site_roles: {
        include: {
          site: {
            select: {
              id: true,
              name: true,
              title: true,
            },
          },
        },
      },
      work_roles: true,
      linkedAccounts: true,
      roles: {
        include: {
          role: true,
        },
      },
    },
  });
  if (!user) return null;
  const systemRoleConfig = await getSystemRoleScopeConfig(user.system_role);
  return {
    ...user,
    system_scopes: allowedSystemRoleScopes(user.system_role, systemRoleConfig.scopes),
  };
}

export class Context implements ContextType {
  asApiUrl: ModifyUrl;
  asBaseUrl: ModifyUrl;
  request: Request;
  scopes: string[];

  get user() {
    return this.$user;
  }

  set user(user: (MyUserDBO & { email_verified: boolean }) | undefined) {
    // The user is treated as email-verified
    this.$user = user ? { ...user, email_verified: true } : undefined;
    noteAuthzRequest(this.$user, this.request, this.$config, { routePattern: this.$routePattern });
    this.scopes = user ? Array.from(getUserScopesSet(user)) : [];
  }

  get authorized() {
    return {
      user: !!this.user,
      preview: !!this.$verifiedPreviewToken,
      curvenote: !!this.$verifiedCurvenoteToken,
      handshake: !!this.$verifiedHandshakeToken,
      job: !!this.$jobPrincipal,
    };
  }

  get token() {
    return {
      preview: this.$verifiedPreviewToken,
      curvenote: this.$verifiedCurvenoteToken,
      handshake: this.$verifiedHandshakeToken,
      session: this.$verifiedSession,
    };
  }

  get claims() {
    return {
      preview: this.$previewClaims,
      handshake: this.$handshakeClaims,
      curvenote: this.$curvenoteClaims,
      job: this.$jobTokenClaims,
    };
  }

  get resend() {
    if (!this.$resend) {
      this.$resend = getResend(this.$config.api?.resend);
    }
    return this.$resend;
  }

  get analytics() {
    if (!this.$analytics?.segment) {
      addSegmentAnalytics(this.$analytics, this.$config.api?.segment);
    }
    return this.$analytics;
  }

  // $config: Awaited<ReturnType<typeof getConfig>>;
  $user?: MyUserDBO & { email_verified: boolean };
  $verifiedPreviewToken?: string;
  $previewClaims?: PreviewTokenClaims;
  $verifiedCurvenoteToken?: string;
  $curvenoteClaims?: CurvenoteTokenClaims;
  $verifiedHandshakeToken?: string;
  $handshakeClaims?: HandshakeTokenClaims;
  /**
   * The job a verified scoped job token acts for, and what it may do (its grants). Set
   * only by `verifyJobToken`, on a route that opted in. A job token never sets `user`: the job's
   * invoker is `$jobPrincipal.onBehalfOf`, and nothing is decided by the invoker's roles.
   */
  $jobPrincipal?: JobPrincipal;
  /** The verified job token's claims. Never the token itself. */
  $jobTokenClaims?: JobTokenClaims;
  /**
   * The queued job an in-process handler is running for, set by `runHandler` under
   * `api.machineTokenFormats.inProcess: recheck` in place of a synthetic handshake. Not a
   * credential: it says only which job this context runs; `user` is the job's invoker.
   */
  $queueJob?: { jobId: string; jobType: string };
  /** The route pattern React Router matched (`args.pattern`), for the authz shadow's records. */
  $routePattern?: string;
  $verifiedSession: boolean;
  $resend?: Resend;
  $analytics: AnalyticsContext;

  getStringReplacements() {
    return sanitizeStringReplacements(this.$config.app?.stringReplacements);
  }

  constructor(
    public $config: Awaited<ReturnType<typeof getConfig>>,
    public $auth: AppAuthenticator,
    public $sessionStorage: SessionStorage,
    request: Request,
    analytics?: AnalyticsContext,
  ) {
    this.request = request;
    this.asApiUrl = withApiBaseUrl(request);
    this.asBaseUrl = withBaseUrl(request);
    this.scopes = []; // this will be set when the user is authenticated, would be better to have this an undefined when not initialised yet
    this.$verifiedSession = false;
    // Use provided analytics instance (from middleware) or create new one
    this.$analytics = analytics ?? new AnalyticsContext();
  }

  initializeFrom(ctx: Context) {
    // Before the user, so the user setter notes the request with its route pattern
    this.$routePattern = ctx.$routePattern;
    this.user = ctx.user;
    this.$config = ctx.$config;
    this.$auth = ctx.$auth;
    this.$sessionStorage = ctx.$sessionStorage;
    this.$verifiedPreviewToken = ctx.$verifiedPreviewToken;
    this.$previewClaims = ctx.$previewClaims;
    this.$verifiedCurvenoteToken = ctx.$verifiedCurvenoteToken;
    this.$curvenoteClaims = ctx.$curvenoteClaims;
    this.$verifiedHandshakeToken = ctx.$verifiedHandshakeToken;
    this.$handshakeClaims = ctx.$handshakeClaims;
    this.$jobPrincipal = ctx.$jobPrincipal;
    this.$jobTokenClaims = ctx.$jobTokenClaims;
    this.$queueJob = ctx.$queueJob;
    this.$verifiedSession = ctx.$verifiedSession;
  }

  privateCdnUrls() {
    return new Set(
      Object.keys(this.$config.api.privateCDNSigningInfo).map((hostname) => `https://${hostname}/`),
    );
  }

  verifyPreviewToken(token: string) {
    try {
      const claims = verifyPreviewToken(
        token,
        this.$config.api.previewIssuer,
        this.$config.api.previewSigningSecret,
      );
      this.$verifiedPreviewToken = token;
      const { scope, scopeId, aud } = claims;
      this.$previewClaims = { scope, scopeId, aud };
    } catch (err: any) {
      console.error('Invalid preview token', err);
      this.$verifiedPreviewToken = undefined;
      this.$previewClaims = undefined;
    }
  }

  async verifyCurvenoteSessionToken(token: string) {
    const payload = token ? decodeTokenPayload(token) : undefined;
    if (!payload) {
      console.error('Could not decode token payload');
    }

    let claims;
    if (payload && payload.iss?.endsWith('/tokens/session')) {
      try {
        claims = validateSessionJWT(this, token);
        // this throws if the token is invalid, immediate 401
        this.$verifiedCurvenoteToken = token;
        const { user_id, name, email } = claims;

        try {
          let user = await getUserById(user_id);
          if (!user) {
            // token is valid but user is not in the sites database yet, only in the editor
            // In test environment, don't try to provision from editor API
            if (process.env.NODE_ENV === 'test' || process.env.APP_CONFIG_ENV === 'test') {
              console.log('Test environment: skipping editor API call for user provisioning');
              throw httpError(
                401,
                `User not found in test environment.${name && email ? `(${name}, ${email})` : ''}`,
              );
            }

            // provide a new user
            user = await provisionNewUserFromEditorAPI(this.$config, {
              uid: user_id,
              displayName: name!,
              email: email!,
            });

            console.log('Provisioned new user from firebase via token verification', user);
          }

          if (!user) {
            throw httpError(401, `User not found.${name && email ? `(${name}, ${email})` : ''}`);
          }
          this.$curvenoteClaims = { aud: payload.aud as string };
          this.user = { email_verified: false, ...user };
        } catch (err) {
          console.error('User not found', err);
          throw err;
        }
      } catch (err) {
        this.$verifiedCurvenoteToken = undefined;
        this.$curvenoteClaims = undefined;
        this.user = undefined;
        throw err;
      }
    }
  }

  async verifyHandshakeToken(token: string, opts?: { allowJobHandshake?: boolean }) {
    const payload = token ? decodeTokenPayload(token) : undefined;
    if (payload && payload.iss === this.$config.api.handshakeIssuer) {
      try {
        const claims = verifyHandshakeToken(
          token.replace(/^Bearer\s?/, ''),
          this.$config.api.handshakeIssuer,
          this.$config.api.handshakeSigningSecret,
        ); // remove 'Bearer '
        // this throws if the token is invalid, immediate 401
        // Route guard: under enforce these throw before anything is set on the context
        const detail = {
          jobType: typeof claims.aud === 'string' ? claims.aud : undefined,
          jobId: typeof claims.jobId === 'string' ? claims.jobId : undefined,
        };
        // Not a job token (e.g. a preview token where the preview and handshake keys are the
        // same): no caller sends one through withContext, so it is refused in every mode
        if (!isJobHandshakeClaims(claims)) {
          refuseHandshakeGuardViolation(this, 'claims_shape', detail);
        }
        if (!opts?.allowJobHandshake) {
          reportHandshakeGuardViolation(this, 'route_not_opted_in', detail);
        }
        // A handshake is a user-derived machine credential: it is minted for a job a user
        // started, so it dies with the account. Refuse it when the job's owner is disabled,
        // pending or waiting for approval, on every route, whatever the guard mode. A job
        // without an owner (invoked_by_id null, or no such row) has no account to check.
        const handshakeJob = await prismaJobOwnerFlags(claims.jobId as string);
        if (handshakeJob?.invoked_by && isInactiveAccount(handshakeJob.invoked_by)) {
          const path = new URL(this.request.url).pathname;
          console.warn('[handshake] refused', JSON.stringify({ failure: 'owner_inactive', path }));
          throw error401();
        }
        this.$verifiedHandshakeToken = token;
        // claims come from the verified token, never from the unverified decode above
        this.$handshakeClaims = {
          audience: claims.aud as string,
          expiry: claims.exp,
          jobId: claims.jobId as string,
        };
        const saUser = await getUserById(this.$config.api.submissionsServiceAccount.id);
        if (!saUser) throw httpError(500, 'Could not recover service account user');
        this.user = { email_verified: false, ...saUser };
      } catch (err) {
        this.$verifiedHandshakeToken = undefined;
        this.$handshakeClaims = undefined;
        this.user = undefined;
        throw err;
      }
    }
  }

  /**
   * Verifies a scoped job token (`scms-job+jwt`, the bare token). Throws a bare 401 when
   * the route has not opted in, when `api.machineTokens` is absent, when the token does not verify
   * (signature, claims, the job row's type, status and token version), or when its job type has no
   * token profile (core, or among `extensionJobs`): a job that runs inside the SCMS never holds one.
   * On success sets `$jobPrincipal` and `$jobTokenClaims`, and nothing else: no user, no scopes, no
   * session. Writes no line on success and one `[job-token] refused` line per refusal, naming the
   * failure and the URL pathname only.
   */
  async verifyJobToken(
    token: string,
    opts: { allowJobToken: boolean; extensionJobs?: JobRegistration[] },
  ): Promise<void> {
    this.$jobPrincipal = undefined;
    this.$jobTokenClaims = undefined;
    const refuse = (failure: string) => {
      const path = new URL(this.request.url).pathname;
      console.warn('[job-token] refused', JSON.stringify({ failure, path }));
      return error401();
    };
    if (!opts.allowJobToken) throw refuse('route_not_opted_in');
    let keys;
    try {
      keys = await loadMachineTokenKeys(this.$config);
    } catch {
      throw refuse('config');
    }
    if (!keys) throw refuse('not_configured');
    const result = await verifyJobToken(token.replace(/^Bearer\s+/i, '').trim(), keys, {
      jobs: dbJobTokenLookup(),
    });
    if (!result.ok) throw refuse(result.failure);
    if (!profileFor(result.principal.jobType, opts.extensionJobs ?? [])) {
      throw refuse('no_profile');
    }
    this.$jobPrincipal = result.principal;
    this.$jobTokenClaims = result.claims;
  }

  async verifySession(session: Session) {
    const user = session.get('user');
    const userId = user?.userId;
    if (userId) {
      try {
        // TODO verify provider tokens to look for provider triggered revoke
        // await verifyProviderAccessViaRefreshToken(...);

        const dbUser = await getUserById(userId);
        if (!dbUser) throw httpError(401, 'Unknown user session');
        if ((user.sessionVersion ?? 0) !== dbUser.session_version) {
          throw httpError(401, 'Session has been signed out');
        }
        // TODO: get email_verified into the model
        this.user = { email_verified: false, ...dbUser };
        this.$verifiedSession = true;
      } catch (error: any) {
        console.log('Error validating token', error.statusText);
        this.$verifiedSession = false;
        this.user = undefined;

        throw redirect('/login', {
          headers: {
            'Set-Cookie': await this.$sessionStorage.destroySession(session),
          },
        });
      }
    }
  }

  async sendSlackNotification(message: SlackMessage) {
    await $sendSlackNotification(message, this.$config.api?.slack);
  }

  defaultEmailProps(): DefaultEmailProps {
    return {
      asBaseUrl: (path) => this.asBaseUrl(path),
      branding: this.$config.app?.branding,
      emailAssets: emailAssetsUrl(this.$config.api?.knownBucketInfoMap?.cdn?.cdn),
    };
  }

  async sendEmail<T extends ResendEventType, P extends object>(
    email: TemplatedResendEmail<T, P>,
    extensionTemplates?: ExtensionEmailTemplate[],
    module?: string,
  ) {
    if (!email.ignoreUnsubscribe && !!(await dbGetUnsubscribedEmail(email.to))) {
      console.log(`Not sending to unsubscribed email: ${email.to}`);
      return;
    }
    const defaultProps = this.defaultEmailProps();
    const jwtKey = this.$config.api?.resend?.apiKey;
    if (jwtKey && !email.ignoreUnsubscribe) {
      defaultProps.unsubscribeUrl = this.asBaseUrl(
        `/unsubscribe?token=${createUnsubscribeToken(email.to, jwtKey)}`,
      );
    }
    await $sendEmail(
      email,
      defaultProps,
      {
        resend: this.resend,
        resendConfig: this.$config.api?.resend,
      },
      extensionTemplates,
      module,
    );
  }

  async sendEmailBatch<T extends ResendEventType, P extends object>(
    emails: TemplatedResendEmail<T, P>[],
    extensionTemplates?: ExtensionEmailTemplate[],
    module?: string,
  ) {
    const emailBatch = (
      await Promise.all(
        emails.map(async (email) => {
          if (!email.ignoreUnsubscribe && !!(await dbGetUnsubscribedEmail(email.to))) {
            console.log(`Not sending to unsubscribed email: ${email.to}`);
            return;
          }
          const defaultProps = this.defaultEmailProps();
          const jwtKey = this.$config.api?.resend?.apiKey;
          if (jwtKey && !email.ignoreUnsubscribe) {
            defaultProps.unsubscribeUrl = this.asBaseUrl(
              `/unsubscribe?token=${createUnsubscribeToken(email.to, jwtKey)}`,
            );
          }
          return { email, defaultProps };
        }),
      )
    ).filter((item) => item !== undefined);
    await $sendEmailBatch(
      emailBatch,
      {
        resend: this.resend,
        resendConfig: this.$config.api?.resend,
      },
      extensionTemplates,
      module,
    );
  }

  /**
   * Identify a user for analytics tracking.
   * Uses the current user from context - no parameters required.
   *
   * @param user - Optional user to identify. If not provided, the current user from context will be used.
   */
  async identifyEvent(user?: SegmentIdentifyUser): Promise<void> {
    const userToIdentify = user ?? this.user;
    if (!userToIdentify) {
      console.log('identifyEvent called but no user in context');
      return;
    }
    await this.analytics.identifyEvent(userToIdentify);
  }

  /**
   * Track an analytics event.
   * @param event - The event name to track
   * @param properties - Additional properties to include with the event
   * @param opts - Options including whether the event is anonymous
   */
  async trackEvent(
    event: AllTrackEvent,
    properties: Record<string, any> = {},
    opts: EventOptions = {},
  ): Promise<void> {
    if (!opts.forceTrackPolls && shouldSuppressTrackEventForDataFetch(this.request)) {
      return;
    }
    // A holder of app:analytics:exclude (ADMIN holds it) is left out, checked without the bypass so
    // the service account's events are still sent. Any holder is left out, from a system role or a
    // custom role too; an operator who gives a custom role this scope stops its events
    if (
      opts.ignoreAdmin &&
      userHasScope(this.$user, app.analytics.exclude, undefined, { ignoreSystemAdmin: true })
    ) {
      console.log('trackEvent ignored for admin:', event);
      return;
    }
    const userId = opts.anonymous ? this.$config.api?.segment?.anonymousUserId : this.user?.id;
    if (!userId) {
      console.log('trackEvent called but no user in context:', event);
      return;
    }
    await this.analytics.trackEvent(event, userId, properties, this.request);
  }
}

export type LoaderActionHandler<T, R> = (ctx: T) => Promise<R>;

export type WithContextOptions = {
  /** Never read the Authorization header: the session cookie alone decides. */
  noTokens?: boolean;
  allowJobHandshake?: boolean;
  /**
   * A scoped job token is a credential on this route. Without it a job token is a bare
   * 401. Only the handlers in platform/scms/app/routes/api/job-token-routes.test.ts
   * opt in, and each checks a grant on the resource its URL names.
   */
  allowJobToken?: boolean;
  /** The registered extension jobs, so a job token for an extension job type with a profile verifies. */
  extensionJobs?: JobRegistration[];
};

/**
 * A context factory wrapper for Remix's loader and action functions.
 *
 * Handles auth and session management, first priority is via a JWT token,
 * then via a session cookie.
 *
 * The wrapped function will still run even if there is not a user.
 *
 * @param args
 * @param fn
 * @returns
 */
export async function withContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts?: WithContextOptions,
) {
  // Every context helper funnels through here, so route params are checked in one place: a
  // path param holding a control character (e.g. `%00` decoded to a NUL byte) can never name a
  // real resource — Postgres rejects `\0` in text values (error 22021) and no id or slug holds
  // one. Reject it here, before auth or any lookup, so each route — including the ones that
  // call `getPrismaClient()` directly — answers a 404 instead of a 500 leaking the Prisma error
  // class, query and SQLSTATE.
  for (const value of Object.values(args.params)) {
    if (typeof value === 'string' && !isSafeRouteParam(value)) throw error404();
  }

  // Try to get analytics from RouterContextProvider (set by middleware)
  // Type assertion needed because context.get is not in the type definition yet
  // TODO: Bring this back in once v8_middleware is supported on vercel
  const analytics = undefined; // (args.context as any)?.get?.(analyticsContext) as AnalyticsContext | undefined;

  const [config, auth, sessionStorage] = await Promise.all([
    getConfig(),
    authenticatorFactory(),
    sessionStorageFactory(),
  ]);
  // The scope helpers' modes come from the config getConfig loaded, not from here
  // Pass analytics to Context constructor if available from middleware
  const ctx = new Context(config, auth, sessionStorage, args.request, analytics);
  const pattern = (args as { pattern?: unknown }).pattern;
  if (typeof pattern === 'string') ctx.$routePattern = pattern;
  await throwOnMinimumCurvenoteClientVersion(ctx, args.request);

  // check for a signature and if valid, add it to the context but allow
  // other auth methods to complete
  const previewToken = new URL(args.request.url).searchParams.get('preview');
  if (previewToken) ctx.verifyPreviewToken(previewToken);

  const token = args.request.headers.get('Authorization');
  if (!opts?.noTokens && token) {
    // A cron token or a queue stamp is never a credential here. Cron tokens are
    // read only by verifyCronRequest on their own endpoint, stamps only by the queue consumer.
    const bare = token.replace(/^Bearer\s+/i, '').trim();
    const kind = peekTokenType(bare);
    if (kind === 'cron' || kind === 'queue') throw error401();
    // A job token goes to its own verifier and nowhere else; it never falls through to
    // the session cookie, and is 401 on a route that has not opted in
    if (kind === 'job') {
      await ctx.verifyJobToken(bare, {
        allowJobToken: !!opts?.allowJobToken,
        extensionJobs: opts?.extensionJobs,
      });
      return ctx;
    }
    await ctx.verifyHandshakeToken(token, { allowJobHandshake: !!opts?.allowJobHandshake });
    if (ctx.authorized.handshake) return ctx;
    await ctx.verifyCurvenoteSessionToken(token);
    // if this is a curvenote token, this request came from the CLI, we're done
    if (ctx.authorized.curvenote) return ctx;
  }

  const session = await ctx.$sessionStorage.getSession(args.request.headers.get('Cookie'));
  await ctx.verifySession(session);

  // The anonymous principal: the shadow decides a request with no user from the ANON
  // role's scopes, read here at most once a minute. Never throws. With no user object to keep the
  // shadow's per-request state, the request itself is noted (`opts.request` on a shadow check).
  // A helper in `scopes` mode answers such a request from the same scopes.
  if (!ctx.user && (authzShadowMode(config) === 'log' || anyAuthzEnforceScopes())) {
    noteAuthzRequest(undefined, ctx.request, config, { routePattern: ctx.$routePattern });
    await primeAnonScopes();
  }

  return ctx;
}

/**
 * Get a context based on verifying the session cookie alone
 */
export async function getCookieContext(request: Request) {
  const [config, auth, sessionStorage] = await Promise.all([
    getConfig(),
    authenticatorFactory(),
    sessionStorageFactory(),
  ]);
  const ctx = new Context(config, auth, sessionStorage, request);
  const session = await ctx.$sessionStorage.getSession(request.headers.get('Cookie'));
  await ctx.verifySession(session);
  return ctx;
}

/**
 * SecureContext
 *
 * Is a class that extends Context exactly but where the user property is is always defined.
 * It can only be constructed from an existing Context object where the user field is defined.
 *
 * This is useful for functions that need to be secure and where we can ensure that the user
 * is always defined.
 */
export class SecureContext extends Context {
  // Narrows the base type to non-null; `declare` avoids declaring a fresh
  // class field so it inherits Context's underlying slot and `strict` mode's
  // definite-assignment check doesn't fire for setter-based assignment below.
  declare $user: NonNullable<Context['$user']>;

  get user() {
    return this.$user;
  }

  // Mirror the base Context setter so `this.scopes` stays in sync with the
  // user. Without this, assignments via `initializeFrom` (or any future
  // `secureCtx.user = ...`) would leave `scopes` at its constructor default
  // of `[]`, because setter dispatch resolves to this subclass first.
  //
  // The declared type matches the getter (non-null) so callers of
  // `secureCtx.user` keep reading a defined user. The runtime `!user` guard
  // is belt-and-braces against inherited methods (e.g. `initializeFrom`)
  // whose body was typechecked against the base `Context` setter, which
  // accepts `undefined`, and against any future direct assignment. Without
  // it, `getUserScopesSet(undefined)` would throw a `TypeError` and mask
  // the intended 401.
  set user(user: MyUserDBO & { email_verified: boolean }) {
    if (!user) {
      this.$user = undefined as never;
      this.scopes = [];
      return;
    }
    this.$user = { ...user, email_verified: true };
    noteAuthzRequest(this.$user, this.request, this.$config, { routePattern: this.$routePattern });
    this.scopes = Array.from(getUserScopesSet(user));
  }

  constructor(ctx: Context) {
    super(ctx.$config, ctx.$auth, ctx.$sessionStorage, ctx.request);
    if (!ctx.user) throw error401();
    this.initializeFrom(ctx);
  }
}

/**
 * @deprecated Usage of this function should be replaced by specific domain contexts, e.g. admin, site contexts
 *
 * A context factory wrapper for Remix's loader and action functions that checks for specific scopes.
 *
 * This is similar to withWorkContext but without work-specific functionality.
 * It verifies that the user has the required scopes before proceeding.
 *
 * @param args
 * @param scopes Array of required scopes
 * @param fn Handler function
 * @returns
 */
export async function withSecureContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  scopes: string[],
): Promise<SecureContext> {
  const ctx = await withContext<T>(args, { noTokens: true });

  const secureCtx = new SecureContext(ctx); // checks for user and throws 401 if not defined
  if (isInactiveAccount(secureCtx.user)) throw error401();

  // Check if user has any of the required scopes
  const hasRequiredScope = userHasScopes(secureCtx.user, scopes);
  if (!hasRequiredScope) throw error401(); // should be 403?

  return secureCtx;
}

/**
 * Context wrapper intended for usage in the Remix app to ensure a user is defined and
 * otherwise redirect to login
 */
export async function withAppContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts?: { noTokens?: boolean; redirect?: boolean },
) {
  // only noTokens: an app route never opts in to a job handshake
  const ctx = await withContext<T>(args, { noTokens: opts?.noTokens });

  if (!ctx.user) {
    const session = await ctx.$sessionStorage.getSession(ctx.request.headers.get('Cookie'));
    throwRedirectOr401({
      ...opts,
      redirectTo: '/login',
      headers: {
        'Set-Cookie': await ctx.$sessionStorage.destroySession(session),
      },
    });
  }

  // Check if user is disabled - treat as authentication failure
  if (ctx.user!.disabled) {
    const session = await ctx.$sessionStorage.getSession(ctx.request.headers.get('Cookie'));
    throwRedirectOr401({
      ...opts,
      redirectTo: '/',
      headers: {
        'Set-Cookie': await ctx.$sessionStorage.destroySession(session),
      },
    });
  }

  // Check if user is pending - redirect to signup flow
  if (ctx.user!.ready_for_approval) {
    throwRedirectOr401({
      ...opts,
      redirectTo: '/awaiting-approval',
    });
  }

  // Check if user is pending - redirect to signup flow
  if (ctx.user!.pending) {
    throwRedirectOr401({
      ...opts,
      redirectTo: '/new-account/pending',
    });
  }

  const secureCtx = new SecureContext(ctx);
  // mark session as verified via cookie
  secureCtx.$verifiedSession = true;
  return secureCtx;
}

/**
 * Context wrapper for app routed that checks for specific scopes
 */
export async function withAppScopedContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  requiredScopes: string[],
  opts?: { redirectTo?: string; redirect?: boolean },
): Promise<SecureContext> {
  // Only apply the `/app` redirect default when the caller has explicitly opted in to
  // redirecting. Otherwise forward opts untouched so `throwRedirectOr401` throws a 401
  // instead of silently redirecting (e.g. action handlers that want the user to see
  // an error, not a navigation, when they lack the required scope).
  const mergedOpts = opts?.redirect ? { redirectTo: '/app', ...opts } : (opts ?? {});
  const ctx = await withAppContext<T>(args);

  if (!userHasScopes(ctx.user, requiredScopes)) {
    const pathname = new URL(args.request.url).pathname;
    console.warn(
      `User does not have the required scopes (${pathname}): ${requiredScopes.join(', ')}`,
    );
    throw throwRedirectOr401(mergedOpts);
  }

  return ctx;
}

/**
 * Context wrapper to ensure user has system-level admin scope in the Remix app
 */
export async function withAppAdminContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts: { noTokens?: boolean; redirectTo?: string; redirect?: boolean } = {},
): Promise<SecureContext> {
  const ctx = await withAppContext<T>(args, opts);

  if (!userHasScope(ctx.user, system.admin)) {
    console.warn(
      'withAppAdminContext',
      args.request.url,
      'user does not have a correct scope on the site',
    );
    throw throwRedirectOr403(opts);
  }

  return ctx;
}

/**
 * Context wrapper for a System screen or action: today's admin gate
 * (`withAppAdminContext`, `system:admin`), then the screen's own scopes (`userHasScopes`), refused
 * with a 403 or the redirect `opts` asks for. An action passes no scopes here and checks each
 * intent's scope with `requireScopes`.
 *
 * Under the bypass a holder of `system:admin` holds every scope, so the second check changes no
 * answer in bypass mode.
 */
export async function withAppSystemContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  scopes: string[],
  opts: { noTokens?: boolean; redirectTo?: string; redirect?: boolean } = {},
): Promise<SecureContext> {
  const ctx = await withAppAdminContext<T>(args, opts);

  if (!userHasScopes(ctx.user, scopes)) {
    const pathname = new URL(args.request.url).pathname;
    console.warn(
      `withAppSystemContext: missing a required scope (${pathname}): ${scopes.join(', ')}`,
    );
    throw throwRedirectOr403(opts);
  }

  return ctx;
}

/**
 * Context wrapper to ensure user has platform admin scope in the Remix app: `app:platform:admin`,
 * which ADMIN holds in its explicit list (the bypass passes it anyway in bypass mode)
 */
export async function withAppPlatformAdminContext<
  T extends LoaderFunctionArgs | ActionFunctionArgs,
>(args: T, opts: { noTokens?: boolean; redirectTo?: string; redirect?: boolean } = {}) {
  const ctx = await withAppContext<T>(args, opts);

  if (!userHasScope(ctx.user, app.platform.admin)) {
    console.warn(
      'withAppPlatformAdminContext',
      args.request.url,
      ctx.user.system_role,
      'user does not have a correct scope',
    );
    throw throwRedirectOr403(opts);
  }

  return ctx;
}

/**
 * Context wrapper intended for usage on API endpoints to ensure the user exists with a
 * valid curvenote token or handshake token with specific claims
 */
// TODO: rename to withSecureAPIContext & return a SecureContext
export async function withAPISecureContext<T extends LoaderFunctionArgs | ActionFunctionArgs>(
  args: T,
  opts?: { allowJobHandshake?: boolean },
): Promise<SecureContext> {
  const ctx = await withContext<T>(args, { allowJobHandshake: opts?.allowJobHandshake });

  // TODO improve and generalise the handshake claims check, align with scopes and resource access?
  const acceptableHandshake =
    ctx.authorized.handshake &&
    ctx.$handshakeClaims?.audience != null &&
    ctx.$handshakeClaims?.expiry > Math.floor(Date.now() / 1000);
  if (!ctx.authorized.curvenote && !acceptableHandshake) {
    console.error('authorized', ctx.authorized);
    console.error('handshake claims', ctx.$handshakeClaims);
    throw error401('Invalid/expired token');
  }

  // A disabled, pending or not-yet-approved user - treat as authentication failure
  if (ctx.user && isInactiveAccount(ctx.user)) throw error401();

  return new SecureContext(ctx);
}
