# Who may call a route

How an SCMS loader or action decides whether the caller may run it, and where each part lives.

## Route contexts

Every loader and action starts with one helper from `packages/scms-server/src/backend/context*.server.ts`: it
resolves the caller, then throws if the route is not theirs. "Redirect" means it redirects rather than throwing an HTTP
error, which it does when given `{ redirect: true }` or a `redirectTo` (`throwRedirectOrError` in `../utils.server.ts`).

| Helper                                                                          | Checks                                                                                                                                      | Returns                                | On failure                                                                                        | Pick it for                                                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `withContext(args, opts)`                                                       | preview token, then the `Authorization` header (handshake, then Curvenote token), then the session cookie                                   | `Context`; `ctx.user` may be undefined | nothing by default; an invalid token throws 401, a stale session cookie redirects to `/login`     | public routes, and routes that do their own checks (the most used helper)                                         |
| `withAppContext(args, opts)`                                                    | signed in, not disabled, not pending or awaiting approval                                                                                   | `SecureContext`                        | redirect to `/login`, `/`, `/awaiting-approval` or `/new-account/pending`; 401 without `redirect` | a signed-in page with no scope of its own                                                                         |
| `withAppScopedContext(args, scopes, opts)`                                      | `withAppContext`, then **all** of `scopes`                                                                                                  | `SecureContext`                        | 401, or redirect with `{ redirect: true }`                                                        | app routes gated by app scopes; loaders pass `{ redirect: true }`, actions leave it off so the user sees an error |
| `withAppAdminContext(args, opts)`                                               | `system:admin`                                                                                                                              | `SecureContext`                        | 403 or redirect                                                                                   | `/app/system` pages                                                                                               |
| `withAppPlatformAdminContext(args, opts)`                                       | `app:platform:admin` or `system:admin`                                                                                                      | `SecureContext`                        | 403 or redirect                                                                                   | `/app/platform` pages                                                                                             |
| `withAppSiteContext(args, scopes, opts)` (`context.site.server.ts`)             | site from `:siteName`; user holds some site role (public sites grant one); then **any** of `scopes` on that site; a system admin skips both | `SiteContextWithUser`                  | 404 (no site, no roles) or 403 (wrong scope); the default opts redirect to `/app`                 | a site's app pages                                                                                                |
| `withAPISiteContext(args, scopes)`                                              | a handshake passes outright; a valid site token passes for scopes a `PUBLIC` role has; otherwise a Curvenote token plus any of `scopes`     | `SiteContext`                          | 401, 404, 403                                                                                     | `/v1/sites/:siteName` routes                                                                                      |
| `withAppWorkContext(args, scopes, opts)` (`context.work.server.ts`)             | work from `:workId`; any of `scopes` on it                                                                                                  | `WorkContext`                          | 404 (no work roles, or no such work), 403 (wrong scope)                                           | a work's app pages                                                                                                |
| `withAppSubmissionContext(args, scopes, opts)` (`context.submission.server.ts`) | the submission belongs to `:siteName`'s site, then a scope on the work (public unrestricted sites only) or on the site                      | `SubmissionContext`                    | 404 throughout                                                                                    | a submission's app pages                                                                                          |
| `withAPISubmissionContext(args, scopes, opts)`                                  | the same, plus a Curvenote token; with `{ allowHandshake: true }` a job handshake skips the scope check                                     | `SubmissionContext`                    | 401, 404                                                                                          | `/v1` submission routes                                                                                           |
| `withAPISecureContext(args)`                                                    | a valid Curvenote token, or a handshake with an audience that has not expired; user not disabled, pending or awaiting approval              | `SecureContext`                        | 401                                                                                               | `/v1` routes not scoped to a site or work. A session cookie alone is **not** enough                               |

`withSecureContext`, `withSecureSiteContext`, `withSecureWorkContext`, `withCurvenoteWorkContext`,
`withScopedSubmissionContext` and `withCurvenoteSubmissionContext` are `@deprecated`: use the `App`/`API` helper for
the same resource. Apart from `withInsecureSiteContext`, the site, work and submission resource contexts refuse an
inactive account (disabled, pending or awaiting approval) with 401 before the resource lookup or resource-scope
check. `withCurvenoteSubmissionReadSiteContext` does the same. On a public-site read, an anonymous caller can still
read the public resource, but inactive credentials are refused rather than authorized. `withInsecureSiteContext`
loads a site without checking access at all. `withSecureContext` has no callers; it
requires **all** of the scopes it is given.

## Scopes

- Scope strings live in `packages/scms-core/src/scopes.ts` as nested objects: `scopes.site.submissions.update`
  is `'site:submissions:update'`. Extension scopes use an `ext:` prefix so they cannot collide with these.
- A user's scopes come from four places, merged by `getUserScopesSet` in
  `packages/scms-server/src/backend/scopes.helpers.server.ts`: their system role
  (`DEFAULT_SYSTEM_ROLE_SCOPES` in `roles.server.ts`, overridable by a `SystemRoleScope` row), their site roles, their
  work roles, and named `Role` rows on the user. A feature flag is a feature scope (`app:<feature>:feature`) plus a
  role in `prisma/feature-flag-roles.mts`. `system:*` scopes are stripped from every system role but `ADMIN`
  and `SYSTEM_SERVICE`, and from custom roles.
- `userHasScope(user, scope, siteName?, opts?)` is the general check; a system admin passes it unless you pass
  `{ ignoreSystemAdmin: true }`, and `userHasScopes` needs **all** of a list. `userHasSiteScope(user, scope, siteId)`
  and `userHasWorkScope(user, scope, workId)` check roles on that one site or work, and also pass for a system admin.
- System admin (`system:admin`) comes from the system role; platform admin (`app:platform:admin`) is an ordinary scope
  on a role. On the client, `ctx.scopes` is the same set with each site scope suffixed by the site name, read by
  `clientCheckSiteScopes`. Hiding UI by scope is not a gate.

## Patterns to follow

**A loader's guard does not protect the action, or a child route.** A POST runs the action alone, so the action repeats
the checks. From `platform/scms/app/routes/new-account/route.pending.tsx`:

```ts
// The loader's checks: only a user still signing up can change their sign-up steps.
if (!ctx.user.pending) throw redirect('/app');
if (ctx.user.ready_for_approval) throw redirect('/awaiting-approval');
```

**An id from the URL or a form must be shown to belong to the context.** A site's page acts only on that site's
submissions, domains and slugs. From `ee/sites/src/routes/$siteName.submissions/route.tsx`:

```ts
// The id comes from the form, so it can name another site's submission: treat that as not found.
if (!submissionVersion || submissionVersion.submission.site_id !== ctx.site.id) { ... }
```

`ee/sites/src/routes/$siteName.domains/db.server.ts` puts the same check in the query
(`findFirst({ where: { id: domainId, site_id: siteId } })`), so the form needs no `site_name` field.

**A feature scope is not a role on the object.** The upload feature flag only says the user may upload at all, so in
`platform/scms/app/routes/app/works.$workId.upload.$workVersionId/route.tsx` both the loader and the action
also call `userHasWorkScope(..., scopes.work.id.update, workId)` with the work roles they load.

**On `/v1`, say which token you accept.** `withAPISecureContext` takes a Curvenote user token or a job handshake,
never a cookie. A site token is a theme, not a user, so `withAPISiteContext` grants it only what a `PUBLIC` role has.
Two routes in `platform/scms/app/routes/api/` show the rest: `v1.sites.tsx` returns a private site only to a
caller with a private-site token for that hostname, and marks that response private so the CDN cannot serve it to
anyone else; `v1.jobs.$jobId.tsx` lets a user token update only that user's own job (403 otherwise).

**404 when it is not theirs, 403 when the scope is wrong.** The contexts answer 404 for a resource the caller has no
role on, so a probe cannot tell existence from permission, and 403 once the caller belongs there but lacks the scope.
Keep that order: the submission contexts compare `submission.site_id` with the URL's site before any scope check.

## Where the tests are

- Guard unit tests sit next to what they guard: the contexts in
  `packages/scms-server/src/backend/context.submission.{scoped,handshake}.spec.ts`, a route's own checks in
  its own test file ([testing-routes.md](testing-routes.md)).
