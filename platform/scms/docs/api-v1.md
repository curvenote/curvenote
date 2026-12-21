# The /v1 API

How the SCMS `/v1` HTTP API is put together, who calls it, and what else moves when it changes.

## Where the routes are, and how one is built

- One module per endpoint in `platform/scms/app/routes/api/`, named after the path with dots and
  `$param` for a URL parameter: `v1.sites.$siteName.kinds.$kindIdOrName.tsx`. A route that needs sibling
  modules is a folder with `route.tsx` inside (`v1.cron.tick/route.tsx`, `v1.sites.$siteName.works/route.tsx`).
- Registration is explicit, not file-system based: `platform/scms/app/routes.ts` builds the tree
  under `route('v1', 'routes/api/v1.tsx', [...])`. Order matters there — `jobs/push-to-drain` and
  `jobs/promote-scheduled` come before `jobs/:jobId`. `v1.$.tsx` is the catch-all and throws 404. Extensions
  mount their own under `...prefix('hooks', getRoutesForMountPoint('v1/hooks'))` by declaring
  `attachTo: 'v1/hooks'` (in the extension's `src/routes.ts`).
- `loader` handles GET, HEAD and OPTIONS; `action` handles everything else. React Router sends `OPTIONS` to
  the loader. A route that supports only one throws `error405()` from the other (`v1.tsx`,
  `v1.sites.$siteName.sign.tsx`).
- In an action, `ensureJsonBodyFromMethod(request, ['POST'], { config: ctx.$config })`
  (`packages/scms-server/src/utils.server.ts`) pins the method and parses the body: 405
  for the wrong method, 400 for a missing `application/json` content-type or bad JSON, 413 over
  `api.jobsApiLimits.payload.maxBytes.jsonBody` (4 MiB). Input is validated
  with `validate(Schema, input)` (`packages/scms-server/src/api.schemas.ts`), which turns zod
  issues into a 400.
- Errors are thrown `Response`s from `httpError` and `error401/403/404/405` in
  `packages/scms-core/src/utils/http.ts`. The body is `JSON.stringify({ ...body, status, message })`
  and `statusText` is the message. `httpError` sets no `Content-Type`, so error bodies are JSON text served
  as `text/plain`.

## Who calls it

- **The `curvenote` CLI** (`@curvenote/cli` on npm). `src/utils/api.ts` (`getFromJournals` /
  `postToJournals`) prefixes `session.config.apiUrl`, which ends in `/v1`
  (`src/session/utils/makeDefaultConfig.ts`). `session.getHeaders()` (`src/session/session.ts`) sends
  `X-Client-Name`, `X-Client-Version` and a bearer **session token** it mints by POSTing the user token to
  that token's `aud` (`/v1/tokens/session`). It uses `/my/*`, `/works*`, `/uploads/*`, `/jobs` and
  `/sites/:venue{,/kinds,/collections,/access,/submissions*}`.
- **The themes**, through `@curvenote/cdn`
  (`packages/cdn/src/loaders.ts`: `getJournal`, `getWorks`, …). Page content comes from the CDN;
  site, works and DOI lookups come from `/v1`. A private site needs a token the theme signs with its
  property key: a hostname token (names the hostname, for `GET /v1/sites?hostname=`) or an access token
  (names the site). Public sites are read anonymously.
- **Extensions** register hooks under `/v1/hooks/*` and authenticate them themselves.
- **Workers and the SCMS's own infrastructure.** Async job workers call back `PATCH /v1/jobs/:jobId` with a
  **handshake token** whose `jobId` claim matches the route param (`createHandshakeToken`,
  `packages/scms-server/src/backend/sign.handshake.server.ts`). Postgres `pg_cron`/`pg_net` calls
  `POST /v1/cron/tick` with `api.cron.secret` as a bearer, and `POST /v1/jobs/push-to-drain` with
  `api.queueConsumerSecret` or an endpoint-scoped handshake. ETL clients call `POST /v1/etl/register-work`
  (one work, keyed by DOI) or `POST /v1/etl/register-works` (a set of works keyed by `Work.key`, with the
  [work relations](work-relations.md) between them) with a bearer user token who is an admin of the site
  named in the body (`.../backend/etl/`). `register-work`'s `cdn` must be one of the deployment's CDN
  buckets or an external storage root listed in `api.etl.allowedCdns`; anything else is `400 Unknown cdn`.
  No SCMS-to-SCMS calls exist here.

## Which context guards a route

Contexts live in `packages/scms-server/src/backend/context*.server.ts`.

- `withContext(args)`: no requirement. Verifies, in order, a `?preview=` token, a handshake token, a CLI
  session token, then the session cookie; also enforces the minimum CLI version. Used by `/v1`,
  `/v1/config`, `/v1/ping`, `/v1/routers/*`.
- `withAPISecureContext(args)`: a valid CLI session token, or an unexpired handshake token with an
  audience; 401 otherwise and for disabled, pending or not-yet-approved users. The most used guard
  on `/v1`.
  `withInsecureSiteContext(args)` loads the site from `:siteName` and checks nothing else.
- `withSecureSiteContext(args)` (marked deprecated, still the most used site context): loads the site, then
  `access.read` for GET/HEAD/OPTIONS or `access.submit` otherwise. A public site reads anonymously; a
  private site needs a site scope or a valid site token. With `{ privateNotFound: true }` a refused read
  of a private site answers 404 rather than 401, so it doesn't confirm the site exists
  (`GET /v1/sites/:siteName`).
- `withAPISiteContext(args, scopes)`: a handshake token passes everything, a site token passes what the
  PUBLIC role allows, otherwise a CLI-authenticated user needs one of `scopes` on the site. Work and
  submission variants: `withAPIWorkContext`, `withAPISubmissionContext`, `withScopedSubmissionContext`.

## Public vs private responses

- CORS is opt-in per route, never a blanket `/v1/*` rule. `publicSiteCors(site, request, read)`
  (`platform/scms/app/lib/cors.ts`) answers `OPTIONS` with 204 and adds
  `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Methods: GET, HEAD, OPTIONS` to what the read
  returns or throws. Private sites get no CORS headers; credentials and `Authorization` are never allowed.
- Cache headers come from `vercelCacheHeaders(options)` (`platform/scms/app/lib/vercel-cache.ts`),
  with the presets `SEMI_STATIC_BURST_PROTECTION`, `NOT_FOUND_PUBLIC_BURST` and `PRIVATE_CACHE_OPTIONS`.
  A response that varies by caller must not be cached at the edge, so routes choose by site, as in
  `ctx.site.private ? PRIVATE_CACHE_OPTIONS : SEMI_STATIC_BURST_PROTECTION`
  (`v1.sites.$siteName.works/route.tsx`); `PRIVATE_CACHE_OPTIONS` emits `Cache-Control: private, max-age=60`.
  The CORS header is a constant `*`, so no `Vary: Origin` is needed.
- A site-less route can be cached at the edge only if it answers everyone the same. `GET /v1/relations` and
  `GET /v1/relations/subjects` do this by showing only works published on public, non-external sites,
  whoever asks (see [work relations](work-relations.md)). `subjects` lists the subjects of a term read as
  _subject term object_: with `hasReview`, the articles that have reviews.

## Response types (DTOs), and tests

- DTOs are declared in `@curvenote/common`, root `packages/common/src/types/index.ts` (`SiteDTO`,
  `SiteWorkListingDTO`, `SubmissionDTO`, `JobDTO`, …). The SCMS builds them with the `format*DTO` functions
  in `packages/scms-server/src/backend/` (e.g. `loaders/sites/get.server.ts`). Changing a shape
  touches every reader: the CLI, `@curvenote/cdn`, the themes and any extensions (search with
  `git grep`).
- The CLI and the themes deploy separately from the SCMS, so the **reader** must tolerate the old shape: add
  fields rather than rename them, land the reader first, and drop the old field only once readers have
  shipped. The one gate the other way is `CURVENOTE_CLIENT_MINIMUM_VERSION` in `minimumClient.server.ts`,
  which 403s older CLI clients.
- Unit tests sit next to the route (`v1.jobs.test.ts`, `v1.sites.test.ts`) and run with
  `bun run test:scms`, which the root `bun run test` leaves out.
- End-to-end suites are in `platform/scms/tests/e2e/`: YAML persona sweeps in `suites/`
  (`api.anon.yml`, `api.auth.yml`, `api.disabled.yml`, `api.pending.yml`) driven by `e2e.spec.ts`, plus
  hand-written specs (`cors.spec.ts`, `works.get.spec.ts`, `sites.public.spec.ts`, …). `e2e.spec.ts` also
  picks up `ee/sites/tests/e2e/suites` and every
  `extensions/*/packages/*/tests/e2e/suites`, so one sweep covers them all. Run from `platform/scms`:
  `bun run test:e2e`, `test:e2e:api:all`, `test:e2e:cors`, `test:e2e:specs`. The harness resets the
  `journals_test` database and starts a dev server on port 3032.
