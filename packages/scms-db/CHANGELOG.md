# @curvenote/scms-db

## 0.39.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System → Database, a new read-only page for system administrators: whether this server's connection to the database is encrypted and verified, the certificate the database presented, and the CA, `sslmode` and `uselibpqcompat` the app is configured with. `@curvenote/scms-db` exports `checkDatabaseTls`, which reads the TLS state of a connection from the pool the app already uses. The page asks for the new `system:database:read` scope, which ADMIN holds by default; the migration `20261211120000_database_scope` grants it on existing databases, so a deploy must apply migrations for an administrator to keep seeing the System menu item.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System › Database tells the browser nothing that identifies the database. The loader returns an explicit shape, built field by field: the server certificate's subject becomes which kind of Supabase host it named (shared pooler, dedicated pooler, or not a Supabase host) rather than the name itself, `sslmode` and `uselibpqcompat` reach the page only as values pg knows or as `unrecognized`, and no warning repeats a raw value, so a password with an unencoded `?` in it cannot ride along in the query string. A verification failure is reported as its code alone (`checkDatabaseTls` in `@curvenote/scms-db`), never as a message naming the host. The page's responses are `Cache-Control: private, no-store`, and the TLS check is cached for ten seconds per pool in each server instance, with concurrent loads sharing one check, so reloading the page cannot hold several of the app's pool connections at once.

## 0.38.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Two SCMS instances can trust each other's requests: each one signs requests with its own key and publishes the public keys at `/.well-known/jwks.json`, and a peer verifies them against the other instance's published keys. The new `Peer` table holds the trusted instances, and System › Peers lists them, adds a partner by origin for each direction, activates or deactivates it, tests the connection and stops it. A partner is Active or Inactive, and a new one starts Inactive. The `peer-keygen` script generates an instance's key pair.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A site's journal can be set up by its ISSN, with the journal DOI optional: the Crossref search finds a journal by ISSN, a journal without DOI is registered by its ISSN, saving a new journal whose ISSN Crossref already has offers Crossref's journal instead, and a site on Curvenote's prefix can generate its journal DOI.

## 0.37.0

### Minor Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - Works can relate to each other: a `WorkRelation` is a directed edge (a review `isReviewOf` a preprint) in Crossref's vocabulary, between two works, or between a work and an external identifier such as a DOI, at either end: a review we host of a preprint we don't, or a preprint we host with a review we don't. It records the version each end was at when it was made. It uses the vocabulary in `@curvenote/common`. `@curvenote/scms-server` has helpers to make an edge once however often it is asserted, from either end's term (`hasReview` is stored as `isReviewOf`), remove it, and read a work's edges from its own end. `works.dbWorksVisibleToUser` says which works a viewer can see (with `work:read`, or published on a public site that isn't external), so an edge shows only to someone who can see both its works.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign people in with a six-digit code or link sent by email, behind the new `auth.email` config; Settings › Linked accounts turns it on after confirming an address. Sessions now carry a revocable `User.session_version`, and every provider's `returnTo` must be a same-site path. Adds the `EmailSignIn` table and the email sign-in template for the code and link.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can verify users' email addresses with a code: a `verify-email` signup step, and Confirm in Settings › My Account. An `email` linked account is pending until its address is verified, and the verified one is the user's new `User.primary_email`. Signed-in users aren't asked to verify: they confirm an address in My Account when they choose to. My Account shows the address as Confirmed or Not confirmed, and Confirm sends a code and checks it on the server.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS users can have several email addresses, each an `email` linked account: Settings › My Account adds one and confirms it with a code, makes a confirmed one primary, and removes any but the primary. Any confirmed address signs in by email, and Linked Accounts lists each one. Adding an address first asks for a code sent to one already confirmed on the account.

  Confirming addresses is off unless `app.emailVerification.enabled` is set: until then My Account lists the addresses with no way to add or confirm one.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - When a DOI registration attempt ends, the site admin who started it with Register or Retry gets an email: the DOI is registered (with Crossref's warning when there is one), or the registration did not complete, with the reason and a link to the submission. Both are drawn in the brand frame (`BrandEmail` from `@curvenote/email`, gradient edge), with the DOI, submission and site as details and the text written for each failure reason; `ee/sites` now depends on `@curvenote/email`, which is now in `packages/email`, so every deploy tree already carries it. A new `DOI_NOTIFY` job sends it, scheduled in the transaction that closes the registration. `DoiDeposit` gains `created_by_id` (who started the attempt) and `notified_at` (set before sending, so an attempt is emailed once); the migration must be applied before this code runs. A registration already in progress when this deploys has no recorded starter, so it ends without an email. Both emails are on the Email Test page (System › Email Test): type a failure code or Crossref's message and the preview shows the email written for it. The extension's client entry lists them and loads the templates on the first preview, so its build now splits chunks.

## 0.36.0

## 0.35.0

### Minor Changes

- Thanks [@rowanc1](https://github.com/rowanc1)! - A submission in a site opens under a menu of its own, in the site menu's place, with a way back to All Submissions: Overview (the page as it was), Versions (the versions listing on a page of its own) and SEO. The SEO page sets the description, thumbnail and banner that search, cards and shares show, each with a reset back to what the work was submitted with. The thumbnail and banner are the submission's own assets: always in the private bucket under `sub/<submissionId>/`, and copied to the public bucket while one of its versions is published (the publish and unpublish jobs move them, like a work version's files). Adds `Submission.description`, `thumbnail` and `banner` (migration `20261031120000_add_submission_description_thumbnail_banner`; the image columns hold storage paths), which the public site works API uses ahead of the work's own, plus `links.banner`. `SecondaryNav` takes `back` and `to`, and the submission version timeline JSON moved from `/versions` to `/timeline`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work owners can archive and unarchive a work from its more-actions menu. `Work.archived` is a new boolean column, and each change is recorded as a `WORK_ARCHIVED` or `WORK_UNARCHIVED` activity with no work version, which the timeline shows under the version that was latest at the time. The new `work:archive` scope is granted to work owners (and, as for every work scope, system admins). `works.setArchived` in `@curvenote/scms-server` checks that scope, writes the change and its activity, and sends a `WORK_ARCHIVED` or `WORK_UNARCHIVED` analytics event. A work already in that state is left unchanged. Archived works show an archive icon in My Works and a badge on their page; nothing is hidden or filtered yet.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The Register DOI dialog asks whether each author without an ORCID is a person or an organization, and Register stays disabled until every highlighted author has an answer. Organizations go to Crossref as organization contributors. The site remembers each answer by the author's name, so the next submission with that author is already set and folded with the other settled authors. A name that differs only in capitals, spaces or punctuation is still asked, with the earlier answer shown as a hint. Retry on a failed registration opens the dialog first when an author still needs an answer. An author marked `collaboration: true` in the MyST source is always an organization. This replaces the warning that asked admins to edit the MyST source for a one-name author. Adds the `SiteDoiAuthor` table and `DOI_AUTHOR_TYPE` to `@curvenote/scms-core`.

## 0.34.0

## 0.33.0

## 0.32.1

## 0.32.0

## 0.31.0

## 0.30.1

## 0.30.0

## 0.29.0

## 0.28.0

## 0.27.0

## 0.26.1

## 0.26.0

## 0.25.0

## 0.24.3

## 0.24.2

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

## 0.24.1

## 0.24.0

### Patch Changes

- [#988](https://github.com/curvenote/curvenote/pull/988) [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove the `(work_id, site_id)` unique constraint migration and Prisma `@@unique`. Submit-to-site now serializes concurrent first-time submits with a PostgreSQL advisory transaction lock instead of relying on a database unique index.

- [#1010](https://github.com/curvenote/curvenote/pull/1010) [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve My Works listing metadata and timeline affordances. Broaden the activity pill to the latest work- or submission-level event, reorder the right column to date then activity then timeline (baseline-aligned and centered), show the timeline link only when a work has multiple versions, and add `v{n}` badges to the work-details version timeline headers. Includes an Activity `(work_id, date_created)` index for efficient listing queries.

## 0.23.0

### Minor Changes

- [#982](https://github.com/curvenote/curvenote/pull/982) [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add cron-backed platform automation for scheduled jobs and check retries. This introduces CronJob schema and admin UI, scoped cron callback authentication, scheduled job promotion, cron-driven queue drain, queue pause/resume controls, CheckServiceRun retry columns, and related job-queue hardening for automated execution.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `WorkVersion.contains` (`String[]`, default `[]`) and backfill existing rows from parent `Work.contains`.

### Patch Changes

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Enforce one submission per work on a site via a unique `(work_id, site_id)` constraint.

## 0.22.2

### Patch Changes

- [#975](https://github.com/curvenote/curvenote/pull/975) [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Give the public works listing/search endpoint (`/api/v1/sites/:siteName/works`)
  its own dedicated database connection pool so its heavy listing/search/count
  queries draw from a separate connection budget and cannot exhaust the shared
  app-wide pool (and vice versa). `scms-db` now exposes
  `getNamedLowLevelPrismaClient(name, …)` for per-name isolated clients/pools, and
  `scms-server` adds `getWorksListingPrismaClient()` which uses the same database
  and identical per-pool tuning as the default client. The whole endpoint path,
  including the shared subject lookups, is routed through the dedicated pool.

  Note: each named pool adds up to its own `max` connections to the backend, so
  the total connection budget is now the sum across pools — size accordingly
  against the database / pooler limits.

- [#975](https://github.com/curvenote/curvenote/pull/975) [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a site/status-scoped `SubmissionSearch` projection for the public works
  listing free-text search. Searchable text (title, authors, DOI, affiliations)
  is `unaccent`-normalised and matched with Postgres full-text search plus a
  pg_trgm fuzzy fallback, scoped by `site_id`/`status` first so the expensive
  match runs only within a single site. Trigger-maintained from
  `SubmissionVersion`/`WorkVersion`/`Work`. The projection is the default search
  path; set `WORKS_SEARCH_PROJECTION_DISABLED=true` as a kill-switch to fall back
  to the legacy ILIKE path instantly without a redeploy.

  The rollout is split across three migrations so each step holds only a short
  lock: DDL (`…120000`), a separate idempotent backfill of existing rows
  (`…120050`), then the `CONCURRENTLY` GIN/btree indexes (`…120100`). If the
  backfill migration times out it can be completed manually via psql using the
  resumable, batched `prisma/scripts/backfill-submission-search.sql`, after which
  `prisma migrate resolve --applied …120050` lets the deploy continue to the
  indexes.

  The listing total now avoids the `Submission`/`SubmissionVersion` join count
  where possible: when search/subject already resolves an id set (and no
  collection/kind/date filter applies) the count is the id-set size, and an
  unfiltered browse count is served directly from the projection
  (`COUNT(DISTINCT submission_id)` via a new `(site_id, status, submission_id)`
  btree).

## 0.22.1

### Patch Changes

- [#973](https://github.com/curvenote/curvenote/pull/973) [`2faf9f0`](https://github.com/curvenote/curvenote/commit/2faf9f02ef08f2e21542f7e88b1af2c4da8084a7) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Tune the Prisma PostgreSQL pool for Vercel function concurrency.

- [#968](https://github.com/curvenote/curvenote/pull/968) [`0e03393`](https://github.com/curvenote/curvenote/commit/0e03393d823fd60a244023c24f4f557e85a00b82) Thanks [@github-actions](https://github.com/apps/github-actions)! - Log PostgreSQL pool errors for production database monitoring.

## 0.22.0

## 0.21.0

## 0.20.2

### Patch Changes

- [#938](https://github.com/curvenote/curvenote/pull/938) [`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend free-text search on the public works listing (`GET /v1/sites/:siteName/works?q=...`) to match affiliation names from `WorkVersion.metadata['frontmatter.myst'].affiliations`.
  - **Index:** add `work_version_affiliations_search_text(metadata)` GIN trigram index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe), extracting each affiliation's `name` (with `institution` fallback).
  - **Query:** add an `OR` branch to `dbSearchSubmissionIds` alongside existing title, author, and DOI predicates; omit the affiliation branch when every query token is a common boilerplate stopword (university, department, school, etc.).
  - **Tests:** integration coverage for Harvard/Wyss-style affiliation metadata; unit tests for the extractor and stopword gate.

  ***

- [#939](https://github.com/curvenote/curvenote/pull/939) [`bbdb72b`](https://github.com/curvenote/curvenote/commit/bbdb72b024095408a010b97172010ac45fecba36) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add Supabase advisor btree indexes for FK columns that Postgres does not index automatically (migration `20260610140000_add_db_performance_indexes`, `CREATE INDEX CONCURRENTLY` for large production tables).
  - **Submission** `work_id` — `/my/submissions?work_id=…`, ETL register-work, work teardown
  - **WorkUser** `work_id` — work → `work_users` joins after DOI/work resolution, work teardown
  - **WorkUser** `user_id` — `/my/works`, `/my/submissions` membership filter, `dbGetUserWorkRoles`
  - **SubmissionVersion** `submission_id` — Submission → versions nested-loop joins
  - **Schema** — declare `Work`/`WorkVersion` GIN trgm indexes in Prisma so `migrate dev` does not generate spurious DROP migrations

- [#940](https://github.com/curvenote/curvenote/pull/940) [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up site DOI resolution under load (`GET /v1/sites/:siteName/doi/:first/:second`).
  - **Query:** start from btree-backed `WorkVersion.doi` / `Work.doi` equality, join to published `SubmissionVersion` rows scoped by `site_id`, then hydrate the DTO by primary key — avoids Prisma `OR` duplicating `WorkVersion` joins and rooting the plan at `SubmissionVersion`.
  - **Index:** partial `(work_version_id, date_created DESC) WHERE status = 'PUBLISHED'` via `CREATE INDEX CONCURRENTLY` for the latest-published probe after DOI lookup.
  - **Index:** `WorkVersion.work_id` btree (`20260610160000`) so the Work-level DOI fallback probes versions by FK instead of seq-scanning the table.
  - **Query:** Work-level DOI branch uses `work_id IN (SELECT … FROM Work WHERE doi = ?)` so the planner can use `WorkVersion_work_id_idx`.

- [#936](https://github.com/curvenote/curvenote/pull/936) [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up exact subject filtering on the public works listing (`GET /v1/sites/:siteName/works?subject=...`).
  - **Index:** add `work_version_subject_normalized(metadata)` expression index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe) for case- and whitespace-insensitive equality on `metadata['frontmatter.myst'].subject`.
  - **Query:** rewrite `fetchSubmissionIdsBySubject` to start from matching work versions and join back through `SubmissionVersion` (status) to `Submission` (site), instead of scanning every submission on the site with an `EXISTS` subquery that evaluates JSON extraction per row.

- [#940](https://github.com/curvenote/curvenote/pull/940) [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add btree index on `WorkVersion.work_id` (migration `20260610160000_add_work_version_work_id_index`, `CREATE INDEX CONCURRENTLY`) for work-scoped version lookups and Work → versions joins on the large `WorkVersion` table.

## 0.20.1

## 0.20.0

### Patch Changes

- [#921](https://github.com/curvenote/curvenote/pull/921) [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Optimise the site DOI endpoint (`GET /v1/sites/:site/doi/:first/:second`).
  - **Correctness:** the no-tag path is now scoped to the requesting site. Previously it resolved a DOI published on _any_ site, so a DOI could leak a work from a different site; it now 404s like the tag path.
  - **Indexes:** added btree indexes on `Work.doi`, `WorkVersion.doi`, and `SubmissionVersion.work_version_id` (the existing trigram GIN indexes only serve `LIKE`/search, and the FK was unindexed), so DOI equality lookups and the DOI→published-version join no longer sequential-scan.
  - **Query:** unified the tag and no-tag paths into a single `SubmissionVersion`-rooted lookup over a shared `where` builder, letting `ORDER BY date_created DESC` + `LIMIT 1` short-circuit at the first match.
  - **Payload:** a narrower select (`siteWorkDtoSelect`) drops the `submitted_by` → `User` join and the submission-version bookkeeping columns the DTO never reads; `formatSiteWorkDTO` now accepts the narrower `SiteWorkDtoInput` (existing callers pass a structural superset and are unaffected).
  - **Caching:** the route now sets Vercel cache headers — semi-static for successful lookups and a burst-protection preset for 404s — so the CDN absorbs repeat traffic (including DOI-scanner probes) instead of the origin/DB.

## 0.19.1

## 0.19.0

## 0.18.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

## 0.17.1

## 0.17.0

## 0.16.3

## 0.16.2

## 0.16.1

## 0.16.0

## 0.15.6

## 0.15.5

## 0.15.4

## 0.15.3

## 0.15.2

## 0.15.1

## 0.15.0

### Patch Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Activity feeds for Export to PDF and Start CHECKS; centralized activity type labels
  - **scms-db**: New activity types `EXPORT_TO_PDF_STARTED` and `CHECK_STARTED` (Prisma schema + migration).
  - **scms-server**: `createWorkActivity()` for work-scoped timeline activities.
  - **scms-core**: `ACTIVITY_TYPE_LABELS`, `getActivityTypeLabel()`, and `formatCheckKind()` for shared activity labels; used by sites and platform.
  - **scms-sites-ext**: Activity feed uses `getActivityTypeLabel` from scms-core (removed local `ACTIVITY_TYPES`).
  - **scms**: Work details timeline logs Export to PDF and Check started activities; timeline uses `getActivityTypeLabel` from scms-core.

## 0.14.4

## 0.14.3

### Patch Changes

- [`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Force package bump because of CI release failure on 0.14.2

## 0.14.2

## 0.14.1

## 0.14.0

### Minor Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade to Prisma ORM v7

### Patch Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extending app-config.schema to allow database DB certificate to be specified, prisma client functions now accept this string as an optional argument
