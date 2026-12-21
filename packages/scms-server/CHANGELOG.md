# @curvenote/scms-server

## 0.39.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - My Account can use the picture of a linked Google, GitHub or Bluesky account as the profile photo. The image editor offers photos from other sources and can be opened from outside. A source's `load` receives an abort signal, `words.sources` words the heading above them, and `PHOTO` (the default photo words) is exported.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System → Database, a new read-only page for system administrators: whether this server's connection to the database is encrypted and verified, the certificate the database presented, and the CA, `sslmode` and `uselibpqcompat` the app is configured with. `@curvenote/scms-db` exports `checkDatabaseTls`, which reads the TLS state of a connection from the pool the app already uses. The page asks for the new `system:database:read` scope, which ADMIN holds by default; the migration `20261211120000_database_scope` grants it on existing databases, so a deploy must apply migrations for an administrator to keep seeing the System menu item.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Update the Anthropic SDK to v1 and stop sending removed sampling parameters in Messages API requests.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `GET /v1/sites/:siteName` no longer returns a private site's details and landing content to anyone. A caller without `site:read` on the site or its site token gets 404, and the private answer is never cached by the CDN. Public sites answer as before. `withSecureSiteContext` takes `{ privateNotFound: true }` for this.

- Thanks [@jarnett93](https://github.com/jarnett93)! - Email confirmation design pass: a wrong code says "Check it and try again" instead of offering a resend that isn't available yet; the Linked Accounts code dialog can send a new code, with the same countdown as the others; the Curvenote Editor sign-in is called "Email and password", not "Firebase Email"; Linked Accounts' row menus name the address for screen readers; and My Account's menu says why the primary address can't be removed. Linked Accounts' code dialog takes its resend countdown from the server, and a code dialog or the email sign-in page sent with its boxes empty asks for the code instead of showing a validation error, without using up a try.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Work detail routes no longer crash with a 500 (Postgres 22021) when a path param isn't a well-formed id or slug: `withSecureWorkContext` and `withAppWorkContext` reject a malformed `workId` with 404 before hitting the database, and the upload and site submission/resume routes do the same for their id and site-name params. The shared error boundary no longer shows an error's message or stack trace outside development.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Route params holding control characters (e.g. a `workId` like `a%00b`) get the route's normal not-found response instead of crashing the loader with an unhandled 500. `withContext` — which every context helper funnels through — rejects any such param before auth or config runs, so every route param (`workId`, `siteName`, `submissionId`, `jobId`, `versionId`, DOI parts, …) is covered at once.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `POST /v1/login` no longer gives a session token to a disabled or pending account, or one waiting for approval, and answers a missing account with 401 instead of 404. API routes, the ETL routes, the job routes, upload commits, CDN signing and job tokens now refuse accounts waiting for approval too, as they already refused disabled and pending ones.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `safeCheckServiceRunDataUpdate` can write a run's status columns in the same update as its data. A check service can name `scopes`: the upload page, the work's checks page and timeline, My Works and a site's submission page offer it and show its runs only to users who hold them, even when its extension's checks are switched off, and the checks route and upload confirm won't dispatch it for anyone else.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates React Router and its companion packages to 7.18.7 across the workspace, fixing the open redirect, CSRF bypass, XSS, and prototype pollution vulnerabilities.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A credential belonging to a disabled, pending or awaiting-approval account no longer elevates on the user-identity paths the insecure contexts leave open: unpublished and embargoed work thumbnails, and the submission preview and private-site details on `/build/:jobId`. Those callers now read as anonymous.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Legacy site, work and submission route contexts now apply the same inactive-account policy as the secured API context: disabled, pending and awaiting-approval accounts receive 401 before resource lookup, authorization or mutations. Anonymous public reads remain available, while public reads made with inactive credentials are refused.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Bounds API and form validation error serialization (`MAX_VALIDATION_ERROR_ISSUES`, `MAX_VALIDATION_ERROR_MESSAGE_LENGTH`) so invalid array bodies cannot amplify a small request into a very large 400 response. Upload stage and commit file metadata also bound `path` and `content_type` lengths through shared `@curvenote/common` constants.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - `POST /v1/uploads/commit` caps its `files` array at `MAX_UPLOAD_COMMIT_FILES` (4096, exported from `@curvenote/common`): each entry costs a staged-object HEAD check and a copy into the CDN, so an uncapped array was an unbounded storage fan-out per request. `POST /v1/uploads/stage` gets the same bound (`MAX_UPLOAD_STAGE_FILES`, 4096): each entry costs a HEAD check and a presigned URL per miss. Over the cap either request is a 400 before any storage call. The CLI and the task converter commit a larger deploy in chunks (`chunkUploadCommitFiles`) and stage it in chunks too (`chunkUploadStageFiles`): `POST /v1/uploads/stage` takes an optional `cdnKey`, and the clients send back the key the first chunk minted, so the whole deploy still commits under one key.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Branded emails load their images from the deployment's own public CDN (`api.knownBucketInfoMap.cdn.cdn`) instead of `cdn.curvenote.com`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `POST /v1/etl/register-work` accepts a `cdn` listed in the new optional `api.etl.allowedCdns` setting (external storage roots), compared with or without a trailing slash. Any other `cdn` must still be one of the deployment's CDN buckets, and the legacy key checks still run either way.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - A job credential is now refused with 401 on every route when the job's owner is disabled, pending or waiting for approval — a legacy handshake at verification, and a scoped job token on both verification and renewal. These are user-derived machine credentials, so they die with the account instead of keeping access to the job after the account is deactivated.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `app:works:create-draft` is listed with the custom-role scopes (`CUSTOM_ROLE_SCOPES`) rather than the admin-only ones, since the dev seed's `my-works-preview` role now grants it: local users can use New Work.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The sign-in code, welcome (and account approved) and submission published emails are drawn in the brand frame through `ScmsBrandEmail`, in Curvenote's look or the deployment's partner look. The sign-in email names the address it was sent to and keeps the code out of the inbox preview; the published email lists the article, the site and its link. Subjects follow the designs (`Welcome to <platform>`, `Your <platform> account is approved`, `Published: <title>`) and come from shared helpers in `@curvenote/scms-core` (`signInEmailSubject`, `welcomeEmailSubject`, `publishedEmailSubject`). The sign-in email leaves out the email preferences link (`ScmsBrandEmail` takes `preferencesLink={false}`), since it is sent whatever the preferences. The admin Email Test page can preview the sign-in email.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - 📨 The site access, work access, sign-up approval request and help request emails are drawn in the brand frame through `ScmsBrandEmail`. Access emails say who added the person, to what and with which role (capitalized), with a fallback when the inviter is unknown; the site email uses the site's title. The approval request links to the user in the admin users list, and the help request quotes the message with a button to email the user; neither shows the email preferences link. Subjects come from new helpers in `@curvenote/scms-core` (`siteRoleEmailSubject`, `workRoleEmailSubject`, `approvalRequestEmailSubject`, `helpRequestEmailSubject`); the compute upsell keeps its own subject. The admin Email Test page can preview the help request. `EmailContent` takes `placeholders={false}` so `ScmsBrandEmail` draws text such as a user's help message as written, braces included.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Reject path params holding a control character (e.g. `%00` decoded to a NUL byte) at the shared `withContext` layer with a 404, and guard the `dbGet*`/`find*` lookup helpers the same way. Postgres rejects `\0` in text values (error 22021), which surfaced as a 500 leaking the `PrismaClientKnownRequestError` message (error class, query and SQLSTATE) on routes such as `/v1/works/:workId`. A param holding a control char can never name a real resource, so every context-wrapped route answers 404 — including routes that call `getPrismaClient()` directly — and the helpers answer a miss (`null`, `false` or `[]`) as a second layer.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A job error is retried as transient only when its message names a 503 or 429 as a number of its own, or a refused or timed-out connection. Before, digits inside an ID counted too, so a failure naming one of the ~3% of job, work or version IDs that contain `503` or `429` was retried instead of failing, and a PEER_SUBMIT send that couldn't be prepared wasn't closed as not sent.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Set `X-Content-Type-Options: nosniff` on every `/v1` response and return API errors as `application/json` without reflecting the request URL.

- Updated dependencies:
  - @curvenote/scms-core@0.39.0
  - @curvenote/scms-db@0.39.0
  - @curvenote/common@0.14.1
  - @curvenote/check-definitions@0.20.2
  - @curvenote/cdn@0.14.1

## 0.38.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Two SCMS instances can trust each other's requests: each one signs requests with its own key and publishes the public keys at `/.well-known/jwks.json`, and a peer verifies them against the other instance's published keys. The new `Peer` table holds the trusted instances, and System › Peers lists them, adds a partner by origin for each direction, activates or deactivates it, tests the connection and stops it. A partner is Active or Inactive, and a new one starts Inactive. The `peer-keygen` script generates an instance's key pair.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The SCMS answers a partner's submissions (`/v1/peer/submission-receiver/submissions`), status questions (`/v1/peer/submission-receiver/status`) and status messages (`/v1/peer/submission-sender/webhook`). Each reads only the partner's signed note, never a session. An accepted submission queues the fetch of its files. A status message finds its site from the submission it names, and a stranger gets the same 401 `not-trusted` whether or not that submission exists.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Extensions can declare a site that sends peer submissions to a partner, or the site that receives them. Only an extension enabled in `app.extensions` counts, and a receiving site that isn't installed yet answers 404, as if none were declared.

  The SCMS builds the body it sends to a partner for a submission version, keeps the exact text sent, and applies the partner's status messages in order, so an older message never overwrites a newer status.

  Submitting a version to a site that sends to a partner queues the send (`PEER_SUBMIT`), retried after 1 s, 5 s, 30 s and 120 s before the version is marked not sent. A receiving SCMS fetches a submission's files (`PEER_FETCH_FILES`), sends a staff status change to the partner (`PEER_STATUS`), and retries status messages that could not be delivered (`PEER_DELIVER`).

  A status change can ask the site's staff for notes for the author, a reason, or a DOI and link (`options.asks` on the transition). The text goes with the status message to the partner and is stored on the status change on both sides; the author sees it under the status line on their submission page. The receiving site's staff timeline doesn't show it yet.

  A receiving SCMS writes a status change and the message it sends in one transaction, as it does a finished files fetch and its message. A fetch stuck for 10 minutes can be picked up again, and one whose job dies is marked failed and reported to the partner. Received files with the same name and slot are both kept. Submit on a sending site that isn't set up to send (no usable partner origin, or a workflow with no not-sent transition) keeps the draft a draft and says so. Each received file gets 4 minutes to download and may be up to 100 MB, and a download that fails for a moment, or a files job cut off mid-download, is retried by the queue instead of failing the version.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission that started from a finished version of a work can start a draft version of that work when the author adds files, and ends that draft version, moving the submission back to the finished one, when she removes every file she added.

  - New exports: `draftVersionRefusal`, `userCanAddVersion`, `dbReturnUnsubmittedVersionToDraft`, `errorNoLongerDraft`, `NO_LONGER_DRAFT`, `DRAFT_CHANGED` and `dangerouslyDeleteAllWorkVersionFiles`.
  - `startDraftVersion` and `endDraftVersionIfEmpty` answer `{ ok: false, message }` when the draft was sent or changed meanwhile, instead of throwing.
  - `cloneDraftWorkVersionFromSource` takes a `cdnKey` for the new version's storage folder and a `tx` to run on the caller's transaction.
  - `dbGetUserDraftsOnSite` lists only drafts on a work that has no finished version.
  - `workVersionLane`, `workVersionLaneSelect` and `newWorkLaneWhere` answer which lane a draft is in from a work version row or in a query, beside `draftLane`.
  - `submit` refuses a draft whose work version is still a draft.
  - Ending that draft version copies the answers given on the Checks step (title, authors, author details and MyST frontmatter) over to the finished version. New export: `WORK_CHANGED`.
  - Starting that draft version replaces a draft version that has no files and no submission, such as one started on the work page and left, instead of refusing.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `GET /v1/relations/subjects?relation=<term>` lists the distinct subjects of a work relation across public sites, such as every preprint with a review on a site (`?relation=hasReview&object_site=<site>`). Each subject is a hosted work or an identifier, with how many matching objects it has, the newest publication date at either end of its edges, and a link to its relations. It filters by `object_site` and `subject_site`, sorts by `latest_desc` or `latest_asc`, and paginates in the database. `scms-server` exports `works.dbListRelationSubjects`, and `works.dbLatestPublicRowsForWorks` and `works.publicWorkFormatter`, which moved there from the `/v1/relations` route.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A link metadata cache: what doi.org says about DOIs we don't host (titles, authors, dates) is kept in a new `LinkMetadata` table, one row per normalized DOI with doi.org's raw CSL-JSON, a status and an expiry from `api.linkMetadata.ttlMinutes` (found rows never expire by default). Requests to doi.org carry `User-Agent: Curvenote-SCMS (mailto:support@curvenote.com)` unless `api.linkMetadata.contactEmail` names another address. `register-works` queues the DOIs at the ends of its edges on every call, dry runs included, as `FETCH_LINK_METADATA` jobs of up to 50 keys, so a harvest fills the cache for edges already ingested. Identifier items in `/v1/relations` and `/v1/relations/subjects` gain `external`, an `ExternalWorkDTO` (new in `@curvenote/common`) shaped like a hosted work, or null; `/v1/relations` sets it for the DOI asked about when we don't host it. `scms-server` exports the `links` loaders.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A link metadata row that doi.org gave no record for now says why in `data`: `reason` (`http` with its `status` and the `host` that answered, `timeout`, `network` with its `code` and `message`, `invalid-json` or `not-a-record`), a 429's or 5xx's `retry_after`, and `elapsed_ms`. A failed fetch is also logged as `[links] doi.org fetch failed` with the DOI, so failures can be diagnosed from the table or the logs. `scms-server` exports the `LinkMetadataProblem` type.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Link metadata fetches from doi.org share a limit across every SCMS instance: 5 requests a second by default (`api.linkMetadata.requestsPerSecond`), counted in `RateLimitCounter`, and at most 3 at once per instance. A fetch waits for room within its deadline (an API response's 1.5-second budget, or about 3.5 minutes in a job); a DOI still waiting then is put off without being written, and queued again, and `FETCH_LINK_METADATA` results count it as `deferred`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - A draft an extension keeps itself, already in its collection and kind, submits without a form: `submitDraftWithoutForm` puts it in the workflow's first state and sends the same notices as a form draft, while a form draft is still submitted by its form. A menu can say `open: false` so its sub-items only show while it or one of them is the page.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - 🔥 System › Migrate: the legacy migration controls (site/collection/kind integrity, work owner and submission work backfills, default domain management) and the page's action are removed. The page keeps its `system:migrate:run` gate and its System menu entry.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A site that sends its submissions to a partner refuses submissions and new versions over the API, which `curvenote submit` uses, with 409 and a message to use the site's submission form. Before, the version waited as pending and was never sent.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Starting a submission to a site again (its dashboard card or Create new) opens the resume dialog when the author has a draft in progress, instead of creating another work. The dialog lists their drafts, most recently changed first, with the step where each stopped. From there they resume one, delete one or all of them, or create a new submission. Drafts past Details and drafts opened with Submit To count too, and saving a draft's step now counts as a change to it. When deleting a draft from a resume dialog fails, in PMC and Foundry too, the dialog now says why in an error toast.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `dbGetUserDraftsOnSite` returns each draft's `workConfirmedVersions`, so the "drafts in progress" list decides a draft's lane from the count rather than a missing value.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - POST /v1/works and POST /v1/works/:workId/versions bound the free-form body fields — authors, author_details, contains and date get count/length caps, author_details and metadata a serialized-size cap — and read at most maxBytes.createWork (4 MiB) of JSON, refusing larger bodies with 413. Every other non-jobs JSON body is capped too: a new maxBytes.jsonBody group (4 MiB) is enforced inside ensureJsonBodyFromMethod, the ETL register-work(s) reads, and PATCH /v1/works/:workId/versions/:workVersionId/contains, whose contains array now also gets count/length caps.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Staged uploads are verified at commit: a staged object is content-addressed by client claim (`<namespace>/<md5>` in the hashstore), and `POST /v1/uploads/commit`, the browser upload's complete step and `storeSubmissionAsset` (a submission's own images staged the same way) now compare the stored object's size and md5 — the provider's own digest when it is trustworthy (S3's ETag, GCS's md5Hash), the object's hashed bytes otherwise — against the declared values before copying anything into a used key, and apply the declared content type to the copy — re-checked against the slot's upload config at the complete step. A mismatching object is deleted so a later stage can re-upload it under the same md5, and a staged object replaced between the check and the copy is caught before its copy is used. A declared `size` must now be a non-negative integer at stage, commit and complete.
  The `uploadConfig` parameters stay optional for compatibility: a caller on the earlier signatures (no `uploadConfig`, or `{ md5, name }` for `storeSubmissionAsset`) compiles and runs as before — its staged bytes are still verified against the declared md5, with the slot match, size and content-type restrictions applying only to callers that pass the config.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Anonymous DOI lookups no longer mint unbounded `LinkMetadata` rows and outbound doi.org fetches. `GET /v1/relations` only enriches the asked DOI when it sits on a work-relation edge, so an arbitrary string can't create a cache row or a request. `normalizeWorkRelationIdentifier` rejects a DOI with a `.`/`..` path segment as a URL parser reads it (`%2e` and `\` included), which a built URL would collapse to a different path. It also rejects a doi.org URL whose path isn't a DOI, and a DOI longer than the cache key's 500-character bound allows. Keys outside that bound are never fetched or stored.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - The link metadata cache refuses a source response over 1MB and keeps it as `missing` with reason `too-large` for a day, so an oversized or hostile doi.org record can't be stored in `LinkMetadata` or echoed back through `/v1/relations`, and the fields an API response echoes are bounded: titles, container titles, publishers and types cut at 1024 characters, author names at 256, and author lists at 200 entries. A response the cache won't read is no longer left downloading in the background, and a year past 9999 is dropped from `date_published`.

- Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - The link metadata fetcher no longer follows a DOI's redirect to an arbitrary host: redirects are followed by hand, only to https on doi.org or a registration agency's metadata service (Crossref, DataCite, mEDRA, JaLC), and a redirect anywhere else is refused as `missing` with reason `redirect` (or `too-many-redirects` after four hops).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A new converter conversion, `myst-curvenote-pdf`, builds a PDF from a work version's MyST package with Curvenote and the typst-plain template, and adds it to the version's files, as the Word to PDF conversions do.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `dbCreateDraftSubmission` can write inside a caller's transaction (`opts.transaction`), as `dbCreateDraftWork` already can, so a draft work and its submission can be made together or not at all.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A service with no database can answer "do I know you?" from the origins in its config: `createAllowlistPeerStore` in `scms-peer` builds a `PeerStore` from a list of partner origins and the `claimJti` the service supplies, and lists its partners as `rows` so the service can ping each one. The check that an entry is a bare peer origin (`parsePeerOrigin`) moved from `scms-server` into `scms-peer` for it, and SCMS reads it from there.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Test connection's client and handler (`pingPeer`, `answerPing`) live in `scms-peer`, so code outside the server can run the same ping. `scms-peer`'s test verifier keeps a key page 10 minutes and fetches it again for a key id it doesn't know, as SCMS's verifier does, and both times are constants SCMS reads. `scms-peer/memory` exports `forgeToken` for tests.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work listings and the relations API keep working on a site with more than 1,000 works. The cache of signed private CDN links now drops the entry used longest ago when it is full, rather than failing every response that includes a work it hadn't yet signed with a 500 (`ECACHEFULL`).

- Updated dependencies:
  - @curvenote/scms-core@0.38.0
  - @curvenote/scms-db@0.38.0
  - @curvenote/scms-peer@0.3.0
  - @curvenote/submission-sender@0.3.1
  - @curvenote/submission-receiver@0.4.0
  - @curvenote/check-definitions@0.20.0
  - @curvenote/common@0.14.0
  - @curvenote/cdn@0.14.0

## 0.37.0

### Minor Changes

- Thanks [@fwkoch](https://github.com/fwkoch)! - Works can relate to each other: a `WorkRelation` is a directed edge (a review `isReviewOf` a preprint) in Crossref's vocabulary, between two works, or between a work and an external identifier such as a DOI, at either end: a review we host of a preprint we don't, or a preprint we host with a review we don't. It records the version each end was at when it was made. It uses the vocabulary in `@curvenote/common`. `@curvenote/scms-server` has helpers to make an edge once however often it is asserted, from either end's term (`hasReview` is stored as `isReviewOf`), remove it, and read a work's edges from its own end. `works.dbWorksVisibleToUser` says which works a viewer can see (with `work:read`, or published on a public site that isn't external), so an edge shows only to someone who can see both its works.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `GET /v1/relations?doi=…` lists what relates to a DOI through work relations, across all public sites: for a preprint's DOI, its reviews and the authors' response; for a review's DOI, the preprint it reviews and the reply to it. Each item is a related work, as the site listing's DTO for the site it is published on, or an identifier for something not hosted, with how it relates to the DOI (`hasReview`, "Reviewed by"). Items are paginated with `limit` and `page`; a bioRxiv version on the DOI is dropped, and `type` filters by relation term, forward or inverse. `works.dbFindWorkIdsByDoi` finds hosted works by DOI, and `works.dbGetRelationsOfIdentifier` reads the edges at an identifier from its end.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `POST /v1/etl/register-works` registers a set of works on a site, and the edges between them and to works we don't host, in one transaction. A work is known by its `Work.key`, so it can have no DOI. A work gets a new version only when its `content_hash` differs from its latest version's, and edges already there are left as they are, so sending the same call twice changes nothing. `dry_run` reports what would be created, updated or left unchanged without writing, and without needing content uploaded. `registerWorkInTx` is register-work's transaction, shared by both endpoints, and `dbUpsertWorkRelation` and the new `dbFindWorkRelation` take a transaction to run in.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign people in with a six-digit code or link sent by email, behind the new `auth.email` config; Settings › Linked accounts turns it on after confirming an address. Sessions now carry a revocable `User.session_version`, and every provider's `returnTo` must be a same-site path. Adds the `EmailSignIn` table and the email sign-in template for the code and link.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can verify users' email addresses with a code: a `verify-email` signup step, and Confirm in Settings › My Account. An `email` linked account is pending until its address is verified, and the verified one is the user's new `User.primary_email`. Signed-in users aren't asked to verify: they confirm an address in My Account when they choose to. My Account shows the address as Confirmed or Not confirmed, and Confirm sends a code and checks it on the server.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS users can have several email addresses, each an `email` linked account: Settings › My Account adds one and confirms it with a code, makes a confirmed one primary, and removes any but the primary. Any confirmed address signs in by email, and Linked Accounts lists each one. Adding an address first asks for a code sent to one already confirmed on the account.

  Confirming addresses is off unless `app.emailVerification.enabled` is set: until then My Account lists the addresses with no way to add or confirm one.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Compute hubs are now records in the database. System admins register BinderHubs and JupyterHubs in System > Compute Hubs, check their health from SCMS, and add each hub to the sites that may use it; a hub can only be removed from the registry once it is on no site. Sites get a Compute page (`/app/sites/<site>/compute`). Its table lists the hubs on the site, each with its description, URL, what uses it and its health; site admins choose which of them the site and each submission kind use, and change the `jupyter` settings for the whole site or for one kind. A site with no hub has no compute: unless its theme config names a server, the site API sends it with no `jupyter` settings, so themes don't fall back to mybinder.org. The site API patches the chosen hubs into `theme_config.jupyter` (`binderUrlOverride` or `dedicatedHub`), so what themes read is unchanged; a site that hasn't saved Site > Compute keeps the server in its theme config until it does. Compute comes with a site's plan: a system admin switches it on with Enable Compute in Site > Advanced. Until then, the Compute page tells site admins that compute isn't in their plan and opens the support dialog, with a message ready, to ask for it. Two new site scopes, `site:compute:read` and `site:compute:update`, go to site admins, and saves and hub changes are recorded on the activity log.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Firebase sign-in answers 401 for a token it can't verify, and for a request with no form body, instead of failing with a 500.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works lists a work again once you start a submission for it: a DRAFT submission version no longer hides the work. A work with one work version and one submission whose versions are all INCOMPLETE stays hidden, and the Drafts page lists exactly the works My Works hides, so the two pages never show the same work.

  My Works is paginated on the server, with search (title, authors or DOI), a site filter and a sort (by created or modified date, newest or oldest first) in the URL, like the submissions listing; it used to load only the 50 newest works. The Drafts page loads 25 draft works at a time, with Load more. Both pages' rules are SQL in `@curvenote/scms-server` (`draftWorkSql`, `dbListMyWorkIds`, `dbListDraftWorkIds`).

  `ui.ListingSortMenu` options take an optional `icon`, shown beside the option and on the button while it is chosen.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission draft's answers, files, resume step and reopen write its form metadata only if no other save changed it since the read, retrying with the fresh metadata, so two saves at once keep both changes.



- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS sends at most 1000 email sign-in codes an hour in all by default, up from 500 (`auth.email.limits.sends`).

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS jobs API now checks who may read, update, create and link each job, and previews and magic links only reach the submission and site they were created for.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - My Works: the list is no longer split into role sections. A Role filter chooses between All, Owned by me, Collaborating on and Viewing (the `roles` URL param, filtered on the server by your highest role on each work), and the list follows the chosen sort alone.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `isAnonUnholdableScope` (the ANON role never holds `site:` or `work:` scopes) moves to `@curvenote/scms-core`, so the System Roles editor and the server read one rule; `@curvenote/scms-server` still exports it.

  System → Roles → System Roles edits every system role's scopes in one matrix: a scope per row, a role per column, groups collapsed and in alphabetical order. Each cell shows whether the role holds the scope and whether that matches its code default, and refuses what the save action refuses (`system:*` on a role other than ADMIN or SYSTEM_SERVICE, site and work scopes on ANON, and `machine:*`, `job:read` and `job:update` on any role). Strings on a role that no group lists appear under "Needs attention". Saving shows what each role gains and loses, and blocks a save that would take the lockout scopes off ADMIN. A save or reset made from an old copy of a role (someone changed the role after the page loaded) is refused with a 409, so it can't silently drop the other change. The comma-separated text field and the "Known scopes" chips are gone.

- Thanks [@fwkoch](https://github.com/fwkoch)! - `normalizeWorkRelationIdentifier` drops a bioRxiv or medRxiv version (`…v2`) from a DOI, so an edge stored with a versioned preprint DOI is found by the plain DOI. `works.dbFindWorkIdsByDoi` matches DOIs by equality, as written and in lowercase, so it uses the DOI indexes. `works.dbWorksVisibleToUser` returns why each work is visible (`read` or `published`), and `works.dbGetWorkRelations` titles the other work by the version on the edge, counts only its finished versions for "now vN", and no longer returns the linker's user id.

  The site works listing's formatter moved from the SCMS app into `@curvenote/scms-server`, as `sites.works` (`formatSiteWorkDTO`, `formatSiteWorkDTOFromSubmissions`, `siteWorkListingSelect`), so `/v1/relations` no longer imports from another route's folder.

- Updated dependencies:
  - @curvenote/scms-db@0.37.0
  - @curvenote/scms-core@0.37.0
  - @curvenote/common@0.13.1
  - @curvenote/check-definitions@0.19.2
  - @curvenote/cdn@0.13.1

## 0.36.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A form draft saves the step its author was on (`readResumeStep`, `withResumeStep`, `resumeStepIndex`, `sites.submissions.drafts.saveResumeStep`), so reopening the draft without a `?step=` lands there.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A job run from the queue builds its links on the app's own address (`app.adminUrl`) instead of `http://localhost`: the unsubscribe and "Manage email preferences" links in emails a job sends, and the submission links in publish and unpublish Slack messages. When `app.adminUrl` is missing or not a URL the job still runs, logs a warning, and its links point at localhost as before.

- Updated dependencies:
  - @curvenote/scms-core@0.36.0
  - @curvenote/common@0.13.0
  - @curvenote/cdn@0.13.0
  - @curvenote/check-definitions@0.19.1
  - @curvenote/scms-db@0.36.0

## 0.35.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `curvenote submit` and `curvenote works register` take `--submission-tags "Blog Post,Tutorial"` to set a submission's tags (site admins only), and `curvenote submission list` shows them and filters with `--submission-tag blog-post`. The API gains `PUT /sites/:site/submissions/:id/tags`, and submission listings return `submission_tags`. `--tags` still sets the version tags.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions can name the scope that submitting to a site they operate needs, with `getSiteSubmitScope`. For an external site (`Site.external`), `userCanSubmitToSite` now checks only that scope, so it takes the extensions as a third argument; an external site no extension gates is closed to everyone. Other sites keep their site-role rules.

- Thanks [@rowanc1](https://github.com/rowanc1)! - A submission in a site opens under a menu of its own, in the site menu's place, with a way back to All Submissions: Overview (the page as it was), Versions (the versions listing on a page of its own) and SEO. The SEO page sets the description, thumbnail and banner that search, cards and shares show, each with a reset back to what the work was submitted with. The thumbnail and banner are the submission's own assets: always in the private bucket under `sub/<submissionId>/`, and copied to the public bucket while one of its versions is published (the publish and unpublish jobs move them, like a work version's files). Adds `Submission.description`, `thumbnail` and `banner` (migration `20261031120000_add_submission_description_thumbnail_banner`; the image columns hold storage paths), which the public site works API uses ahead of the work's own, plus `links.banner`. `SecondaryNav` takes `back` and `to`, and the submission version timeline JSON moved from `/versions` to `/timeline`.

- Thanks [@fwkoch](https://github.com/fwkoch)! - Work owners can archive and unarchive a work from its more-actions menu. `Work.archived` is a new boolean column, and each change is recorded as a `WORK_ARCHIVED` or `WORK_UNARCHIVED` activity with no work version, which the timeline shows under the version that was latest at the time. The new `work:archive` scope is granted to work owners (and, as for every work scope, system admins). `works.setArchived` in `@curvenote/scms-server` checks that scope, writes the change and its activity, and sends a `WORK_ARCHIVED` or `WORK_UNARCHIVED` analytics event. A work already in that state is left unchanged. Archived works show an archive icon in My Works and a badge on their page; nothing is hidden or filtered yet.

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - GET /v1/sites?hostname= returns a private site only to a caller that sends the site's private-site hostname token, which the theme now sends when it looks its site up by hostname. Public sites are returned as before.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extensions can provide site seeds with `getSiteSeeds`: Platform › Extensions shows each site's status and submission counts on the extension's tab, or an install button while the site is missing. `dbCreateSite` now honors `restricted`, takes a kind's title and description from its `content`, and keeps the workflows it is given on a private site: System › Add site sets `PRIVATE` itself.

- Updated dependencies:
  - @curvenote/scms-core@0.35.0
  - @curvenote/check-definitions@0.19.0
  - @curvenote/common@0.12.0
  - @curvenote/scms-db@0.35.0
  - @curvenote/cdn@0.12.0

## 0.34.0

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - The SCMS server starts faster. The storage SDKs (GCS, Azure, S3), Pub/Sub, firebase-admin, the Anthropic SDK, the ATProto packages and react-email now load when they're first used rather than at startup, and date-fns and react-day-picker are bundled so only what's used is included. A cold import of the server build loads about 1,700 files instead of about 5,700.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - `@curvenote/scms-core/server` is a new entry point with everything server code takes from scms-core and none of the React component library, and `@curvenote/scms-core/emails` holds the email templates. scms-server and scms-doc-preview import from these instead of the main entry, so a server cold start no longer loads the UI library through them. Import from `@curvenote/scms-core/server` in server code.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - SCMS can sign in against the Firebase Auth emulator: set `auth.firebase.emulator` (`host`, `projectId`) in a development app-config, and the server and browser use the emulator instead of a Firebase project.

- Updated dependencies:
  - @curvenote/common@0.11.1
  - @curvenote/scms-core@0.34.0
  - @curvenote/check-definitions@0.18.2
  - @curvenote/cdn@0.11.1
  - @curvenote/scms-db@0.34.0

## 0.33.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - `sites.users.grantSiteUserRole` and `sites.users.revokeSiteUserRole` grant and revoke a site role and return `{ ok: true, info }` or `{ ok: false, status, message }`. `sites.submissions` gains the SQL pieces both listings build on: `submissionSearchSql` (and the `escapeIlikePattern` it uses, which the v1 works API also imports), `dateRangeSql`, `cardVersionOrderSql` and `LISTING_CARD_STATUSES`. Site role analytics events are part of `TrackEvent`.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A navigation item with `extension: <id>` is hidden, and never picked as the default route, when that extension is not configured or has `enabled: false`. The field is typed on scms-core's `SimpleNavItemType`.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A `listings` namespace holds the SQL pieces any raw-SQL listing builds on: `dateRangeSql` (moved from `sites.submissions`, which still re-exports it) and `listingPageSql`, the `LIMIT` / `OFFSET` for a 1-based page.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Platform › Messages lists messages a page at a time: `dbListMessages` and `dbCountMessages` take a `MessageListingQuery` (search, status, type and module filters, a `date_created` window, newest or oldest first, page and page size) and replace `dbGetMessages` and its `MessageQuery`. `dbGetMessageCounts` also returns the oldest message's `earliestDateCreated`.

### Patch Changes

- Updated dependencies:
  - @curvenote/scms-core@0.33.0
  - @curvenote/check-definitions@0.18.1
  - @curvenote/scms-db@0.33.0

## 0.32.1

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.18.0
  - @curvenote/scms-core@0.32.1
  - @curvenote/scms-db@0.32.1

## 0.32.0

### Patch Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Publishing copies every file of a work version to the public CDN. Storage listings on GCS and S3 stopped at the first 1000 objects, so works with large `static_files` bundles were published with the tail of their files missing.

- Updated dependencies:
  - @curvenote/scms-core@0.32.0
  - @curvenote/scms-db@0.32.0

## 0.31.0

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.31.0
  - @curvenote/scms-db@0.31.0

## 0.30.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a live DOI now only locks its last published version: while another version stays published, the DOI keeps resolving to it, so any version can be unpublished or retracted with the usual confirmation. Every status change on the submission page is confirmed in a dialog instead of a browser confirm, and a system admin taking the last published version offline sees which DOI stops resolving.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - System admins no longer get `app:works:web-article-generation` by default, so uploading a Word file as a system admin no longer starts a web conversion. The Web Version timeline row, its preview link and Retry now follow the same rule as starting the conversion: only users granted the scope see them, and being a system admin is not enough. Grant the scope under **System → Roles** where it is wanted.

- Updated dependencies:
  - @curvenote/scms-core@0.30.1
  - @curvenote/scms-db@0.30.1

## 0.30.0

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The submission page names a DOI that is still being registered only to members who can see DOIs. Other members still see unpublish as unavailable and can contact Curvenote, and the timeline shows them DOI registration events without the DOI or the failure details.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission with a DOI registered or being registered can no longer be unpublished or retracted, from the site, the API, the jobs endpoint or a queued job, and a Site with such DOIs can no longer be made private; a Curvenote system admin still can, after a warning that names the DOI on the submission page and counts the DOIs that break in the Site settings. The submission page and the Site settings show those actions as unavailable with a way to contact Curvenote, and a refused change now shows a message. DOI registration waits until an unpublish in progress finishes, and a private Site cannot register DOIs: it no longer shows Register, Retry or DOI Registration.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - Send PostHog events for the life of a DOI registration: `doi_registration_attempted`, `doi_registration_succeeded`, `doi_registration_failed` and `doi_registration_refused`. Adds `captureServerEvent` (never throws, short timeout) to `@curvenote/scms-server` and the `analytics.posthog.apiName` and `analytics.posthog.environment` options. A refused registration now carries a coarse `code`.

- Updated dependencies:
  - @curvenote/common@0.11.0
  - @curvenote/scms-core@0.30.0
  - @curvenote/cdn@0.11.0
  - @curvenote/check-definitions@0.17.6
  - @curvenote/scms-db@0.30.0

## 0.29.0

### Minor Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add `myst-curvenote-web` conversion type, grant system admins `app:works:web-article-generation` by default, and pass `invoked_by_id` through job `onJobPatch`.

### Patch Changes

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Restrict myst-curvenote-web converter input to files under the Foundry sources prefix (default `sources/myst`); drop loose filename/media fallbacks and reject path escape.

- [#1097](https://github.com/curvenote/curvenote/pull/1097) [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448) Thanks [@rowanc1](https://github.com/rowanc1)! - Add site admin UI for Typography (Google or uploaded fonts with live preview) and Domains & Redirects (ordered redirect rules with validation). Also adds font license metadata on Advanced, theme_config validation, and site design activity types.

- [#1103](https://github.com/curvenote/curvenote/pull/1103) [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Link converter jobs at enqueue (drop Job.payload JSONB scan), send only sanitized linked-job fields to the browser, guard web Retry against in-flight jobs, and harden dockerAwareFetch (signal/Request headers) while sharing it for signed URL downloads.

- Updated dependencies [[`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`e0f9a6c`](https://github.com/curvenote/curvenote/commit/e0f9a6ca2644c6e4e3ffaef885262fabe45c7526), [`cdd9bb3`](https://github.com/curvenote/curvenote/commit/cdd9bb349f3f1f5c0c7eb1637ba4ddc85820f448)]:
  - @curvenote/common@0.10.0
  - @curvenote/scms-core@0.29.0
  - @curvenote/cdn@0.10.0
  - @curvenote/check-definitions@0.17.5
  - @curvenote/scms-db@0.29.0

## 0.28.0

### Minor Changes

- [#1096](https://github.com/curvenote/curvenote/pull/1096) [`a0a1436`](https://github.com/curvenote/curvenote/commit/a0a14367e750a3a306bba5714f0f67fb2d4aa4d2) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add the DOI registration foundation: `DoiRegistration`, `DoiDeposit` and `Submission.doi`,
  registration statuses and Crossref job types, a Crossref deposit and result client in the sites
  extension, DOI resolution through `Submission.doi` before work DOIs (also shown as the DOI in the
  site-work DTO), and a guard that keeps a Site's DOI setup from being unlinked or reset while it has
  registered DOIs.

- [#1084](https://github.com/curvenote/curvenote/pull/1084) [`b37915e`](https://github.com/curvenote/curvenote/commit/b37915e49a5de2bad6016a8b6a07daa8f95651fc) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add the site DOI configuration foundation: the `SiteDoiConfig` model, `site:doi`
  scopes for admins and members, Crossref config, and a Crossref client in the sites
  extension that looks up prefix owners and checks a depositor role.

### Patch Changes

- [#1099](https://github.com/curvenote/curvenote/pull/1099) [`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Show each step of a DOI registration in the submission DOI row: sending, waiting for Crossref,
  registered (with Crossref's warning, if any), or unsuccessful with a readable reason and Retry. The
  row refreshes itself while Crossref works, and the timeline shows the result with the same reason.
  A DOI registered on the submission now wins over the work's DOI in the site submissions list and on
  the work's submission page. The failed activity reads "DOI registration unsuccessful".

- [#1073](https://github.com/curvenote/curvenote/pull/1073) [`e63c0eb`](https://github.com/curvenote/curvenote/commit/e63c0eb50ceeea766c3c2317ecb5ffafe7007bbf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add optional `JobRegistration.onJobPatch` hook invoked after `PATCH /api/v1/jobs/:jobId` so extension jobs can map worker updates onto metadata.

- [#1095](https://github.com/curvenote/curvenote/pull/1095) [`7332122`](https://github.com/curvenote/curvenote/commit/7332122f5e234b8522bc3b91c415bdfc176d1478) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Show how many submissions use each tag on the site Tags page, and say how many
  submissions lose the tag in the delete confirmation. The count includes unlisted
  submissions, since deleting a tag removes it from all of them.

- [#1086](https://github.com/curvenote/curvenote/pull/1086) [`1178a42`](https://github.com/curvenote/curvenote/commit/1178a4293bc80226e0ecda52d02d602351852bc8) Thanks [@"This](https://github.com/"This)! - Reword the tag 404 messages as sentences, so they read well when shown to the
  tag no longer exists" and "This submission no longer exists".
- Updated dependencies [[`749e4a3`](https://github.com/curvenote/curvenote/commit/749e4a36cd81e64c3b9591d807ecea26a8d5be23), [`3a0c253`](https://github.com/curvenote/curvenote/commit/3a0c253670582c49d2a04fc08f6338d2f3653420), [`a0a1436`](https://github.com/curvenote/curvenote/commit/a0a14367e750a3a306bba5714f0f67fb2d4aa4d2), [`e63c0eb`](https://github.com/curvenote/curvenote/commit/e63c0eb50ceeea766c3c2317ecb5ffafe7007bbf), [`b37915e`](https://github.com/curvenote/curvenote/commit/b37915e49a5de2bad6016a8b6a07daa8f95651fc), [`c520f82`](https://github.com/curvenote/curvenote/commit/c520f82c12cd1dd6b6fd92f2b16fa4bbe57200c3)]:
  - @curvenote/scms-core@0.28.0
  - @curvenote/scms-db@0.28.0

## 0.27.0

### Minor Changes

- [#1091](https://github.com/curvenote/curvenote/pull/1091) [`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - **Breaking:** `SiteDTO.tags` no longer includes the internal catalog `id`. Each tag is
  now `{ name, label }` (`TagRefDTO`); key on `name`, which is unique per site and
  URL-safe. This affects every payload built by `formatSiteDTO`: `GET /v1/sites/:siteName`,
  the sites listing, `my/sites`, and the site update response.

### Patch Changes

- Updated dependencies [[`dd67dab`](https://github.com/curvenote/curvenote/commit/dd67daba6879da9bc245828fd93df298e769009b), [`b2adb3e`](https://github.com/curvenote/curvenote/commit/b2adb3e78e5a2f4c860eeea0cb50bf5098d79bdb)]:
  - @curvenote/scms-core@0.27.0
  - @curvenote/common@0.9.0
  - @curvenote/cdn@0.9.0
  - @curvenote/check-definitions@0.17.4
  - @curvenote/scms-db@0.27.0

## 0.26.1

### Patch Changes

- Updated dependencies [[`abe82ca`](https://github.com/curvenote/curvenote/commit/abe82cae178600ef6b256cce0c6bb5e115df83d6)]:
  - @curvenote/scms-core@0.26.1
  - @curvenote/scms-db@0.26.1

## 0.26.0

### Minor Changes

- [#1075](https://github.com/curvenote/curvenote/pull/1075) [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add a site-admin Tags catalog: list, create, rename the display label, and
  delete editorial tags. Catalog writes stay on the admin page; `name` is
  immutable after create; delete cascades assignments.

- [#1069](https://github.com/curvenote/curvenote/pull/1069) [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57) Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Add editorial tags on submissions: a site-scoped catalog, add and remove from
  the site-admin submission details page, display on the submissions listing, the
  catalog on `GET /v1/sites/:siteName`, and `submission_tags` on the published
  work payload.

### Patch Changes

- Updated dependencies [[`e0184b9`](https://github.com/curvenote/curvenote/commit/e0184b9bafd53feadea8f5ed4db98fa87adcb6c6), [`93e3133`](https://github.com/curvenote/curvenote/commit/93e3133b9102a5e4a831f24b1bbcf2808930402a), [`1a86b7b`](https://github.com/curvenote/curvenote/commit/1a86b7b1afd7ac75a8e888790cf3c217105bca57)]:
  - @curvenote/scms-core@0.26.0
  - @curvenote/common@0.8.0
  - @curvenote/cdn@0.8.0
  - @curvenote/check-definitions@0.17.3
  - @curvenote/scms-db@0.26.0

## 0.25.0

### Patch Changes

- [#1070](https://github.com/curvenote/curvenote/pull/1070) [`7ceaaf4`](https://github.com/curvenote/curvenote/commit/7ceaaf4d7dea7fcfa168977d179ad085ea7952e4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow job handshake tokens to call submission status APIs without site scopes (fixes PMC deposit status callbacks).

- [#1072](https://github.com/curvenote/curvenote/pull/1072) [`e48a7d8`](https://github.com/curvenote/curvenote/commit/e48a7d870f62dbc572e1471b9f41b97b9ee25749) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a MEDIA section on the site-admin submission details page that shows the active work version thumbnail (or a No Thumbnail placeholder), resolving presence via CDN config in the page loader for correct SSR.

- Updated dependencies [[`959bcf4`](https://github.com/curvenote/curvenote/commit/959bcf4de568bb924974cd11949f08601105217a), [`320c3fb`](https://github.com/curvenote/curvenote/commit/320c3fbc2d16b651bca684cb363f0b642cd29649)]:
  - @curvenote/scms-core@0.25.0
  - @curvenote/scms-db@0.25.0

## 0.24.3

### Patch Changes

- [#1054](https://github.com/curvenote/curvenote/pull/1054) [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove unused `api.integrations` JWK signing path (`createIntegrationToken` / `verifyIntegrationToken`, `GET /v1/keys`, and related config schema / key-generation scripts)

- [#1059](https://github.com/curvenote/curvenote/pull/1059) [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix CDN object signing against local MinIO / path-style private CDN URLs by resolving the storage bucket via `knownBucketFromCDN` with a private-CDN hostname fallback (`resolveBucketForCdn`)

- [#1055](https://github.com/curvenote/curvenote/pull/1055) [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extract upload document preview, metadata extraction, and related UI into shared packages

  - Add `@curvenote/scms-doc-preview` for the manuscript preview/extract/thumbnail server pipeline
  - Add a thin Anthropic client and work-version metadata/checks helpers to `@curvenote/scms-server`
  - Move reusable upload/preview UI and adapters into `@curvenote/scms-core`
  - Keep the upload route as a thin loader/action composition shell

- Updated dependencies [[`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`e9ea434`](https://github.com/curvenote/curvenote/commit/e9ea4348f73dc9eb85ead004b038d63215a81f79), [`ad989fe`](https://github.com/curvenote/curvenote/commit/ad989fe262369cfb19425b8d8191500d38718aec), [`1d7f83a`](https://github.com/curvenote/curvenote/commit/1d7f83a0f190228d9be7bc9b768b982352bc5e78), [`966468b`](https://github.com/curvenote/curvenote/commit/966468b6a5dfae0b5054409bdc6697c54dc257bf)]:
  - @curvenote/scms-core@0.24.3
  - @curvenote/check-definitions@0.17.2
  - @curvenote/scms-db@0.24.3

## 0.24.2

### Patch Changes

- [#1051](https://github.com/curvenote/curvenote/pull/1051) [`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Coordinate dependency security and alignment updates across SCMS and CLI:

  - Pin transitive security overrides (undici, body-parser, fast-uri, ip-address, and related)
  - Bump mermaid / DOMPurify and Prisma 7.9.1 (+ Hono node-server floor)
  - Upgrade CLI `jsonwebtoken` to v9
  - Unify `react-router` / `@react-router/*` on 7.18.2
  - Align vitest v4 and dotenv v17 holdouts

- Updated dependencies [[`1d7cddc`](https://github.com/curvenote/curvenote/commit/1d7cddc57c4af3acfcc1df1c41163d8599415181)]:
  - @curvenote/scms-core@0.24.2
  - @curvenote/scms-db@0.24.2
  - @curvenote/check-definitions@0.17.1

## 0.24.1

### Patch Changes

- [#1033](https://github.com/curvenote/curvenote/pull/1033) [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7) Thanks [@fwkoch](https://github.com/fwkoch)! - Cross site DOI resolution

- Updated dependencies [[`3bf6a03`](https://github.com/curvenote/curvenote/commit/3bf6a03777af263b2be674c7a6a2ca5e33734022), [`84849b3`](https://github.com/curvenote/curvenote/commit/84849b3a9aef742acb7e5e297362e871a669c9a7)]:
  - @curvenote/cdn@0.7.0
  - @curvenote/common@0.7.0
  - @curvenote/scms-core@0.24.1
  - @curvenote/check-definitions@0.17.0
  - @curvenote/scms-db@0.24.1

## 0.24.0

### Patch Changes

- [#1007](https://github.com/curvenote/curvenote/pull/1007) [`4a74c9e`](https://github.com/curvenote/curvenote/commit/4a74c9e3d116940fe5b277ca9c0c00c3985556d3) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add generic check-run Slack event types (`CHECK_RUN_STARTED`, `CHECK_RUN_MILESTONE`, `CHECK_RUN_ERROR`, `CHECK_RUN_RETRY`, `CHECK_EULA_ACCEPTED`) so extension check packages can emit operational notifications on the existing `api.slack.webhookUrl` channel. Document the new events in the Slack integration guide; check-specific deep links remain in extension packages (e.g. text-integrity and proofig), not in core.

- [#985](https://github.com/curvenote/curvenote/pull/985) [`c5799cd`](https://github.com/curvenote/curvenote/commit/c5799cda9792c53edc7fed1945f6d833d186b3d1) Thanks [@github-actions](https://github.com/apps/github-actions)! - Update worker url to call back to configured api url

- [#1025](https://github.com/curvenote/curvenote/pull/1025) [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99) Thanks [@stevejpurves](https://github.com/stevejpurves)! - UI create-new-version / draft upload versions no longer inherit prior `contains` labels (e.g. `myst`); drafts start as `files`-only until the converter merges `myst`. CLI register/push still set `contains: ['myst']` explicitly.

- [#1024](https://github.com/curvenote/curvenote/pull/1024) [`8fc27ba`](https://github.com/curvenote/curvenote/commit/8fc27ba2bb0f5af582e6a5aa79d592d833b15f78) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Export `sendJobPubSubMessage` (and related Pub/Sub types) from the jobs public API so extension packages can dispatch Cloud Run workers without embedding publish logic in core.

- [#988](https://github.com/curvenote/curvenote/pull/988) [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Remove the `(work_id, site_id)` unique constraint migration and Prisma `@@unique`. Submit-to-site now serializes concurrent first-time submits with a PostgreSQL advisory transaction lock instead of relying on a database unique index.

- [#985](https://github.com/curvenote/curvenote/pull/985) [`7c6db18`](https://github.com/curvenote/curvenote/commit/7c6db185b58ac0df272116169eb78b645e822136) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add Slack (and Segment) notifications when site admins create or delete a site service account, and when they create or delete tokens for that account. Shared event types live in scms-server; site-specific message/metadata helpers live in the sites extension.

- [#1017](https://github.com/curvenote/curvenote/pull/1017) [`24ddd4c`](https://github.com/curvenote/curvenote/commit/24ddd4c32ced773475965e60086e204b08b05395) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Updates work version clone function to allow for different seeing patterns

- [#1021](https://github.com/curvenote/curvenote/pull/1021) [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename version-scoped document preview cache Object ids from `docx:preview:v3:` to `upload:preview:` (PDF and DOCX alike). Delete legacy `docx:preview:v3`, `docx:preview:v2`, and md5-only rows on confirm-work cleanup, draft work deletion, and preview artifact removal. When cloning a draft version, seed preview cache from legacy source rows when the new-prefix row is absent.

- [#985](https://github.com/curvenote/curvenote/pull/985) [`29275c0`](https://github.com/curvenote/curvenote/commit/29275c06b14df346ed903143f2dd8853e1a22256) Thanks [@github-actions](https://github.com/apps/github-actions)! - Work contributors can dispatch check runs

- [#1009](https://github.com/curvenote/curvenote/pull/1009) [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Move checks dispatch from global `app:works:checks:dispatch` to per-work `work:checks:dispatch` for owners and contributors, grant all work roles `work:checks:read`, and gate checks UI visibility on `app:works:checks:feature`. Viewers can see check results and timelines but cannot run checks, retry failed runs, or trigger third-party report flows; platform routes reject dispatch intents without the work scope. Extension activity mounts receive `canDispatchChecks` and omit action paths for read-only users.

- [#1025](https://github.com/curvenote/curvenote/pull/1025) [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rename `app.webVersionPreviewUrl` to `app.workVersionPreviewUrl`. Hardcode preview JWT audiences (`scms-preview` for submissions, `scms-work-preview` for work versions) beside the existing scope constants in preview token minting.

- [#1008](https://github.com/curvenote/curvenote/pull/1008) [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improve work user access controls and scope consistency. Rename the work users read scope to `work:users:read`, grant viewers read access to the work users list, and gate the "Who can access this?" menu item on that scope. On the work users page, show role removal controls and the add-user form only for users with `work:users:update` (owners and system admins); contributors and viewers can still read the list to identify owners.

- [#1011](https://github.com/curvenote/curvenote/pull/1011) [`60d36e0`](https://github.com/curvenote/curvenote/commit/60d36e0cc769196b785ffea41f4e453f16a0a602) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add platform work-version cloning for new draft versions. Introduce `cloneDraftWorkVersionFromSource` with an injectable `seedMetadataFromSource` hook (flow-agnostic base seeder in core), reference-copied files, and best-effort document preview cache seeding; lift preview cache helpers into `@curvenote/scms-core`. Article create-new-version clones from the latest non-draft predecessor and uses an article seeder that keeps frontmatter while dropping inherited files, upload analysis, and preview thumbnail listings (selected thumbnail still inherits via `workVersion.thumbnail`). Draft resume is relaxed and routes PMC drafts to deposit vs article upload. Upload UI shows inherited thumbnails with a pinned Current tile and accepts stored thumbnail keys on confirm. Extract `shouldDeleteUploadedFileFromStorage` as the single policy for multi-version file removal, with unit and handler tests. Resume-draft dialogs show `v{n}` version tags on list items; tune `VersionTagBadge` padding for readability.

- [#1027](https://github.com/curvenote/curvenote/pull/1027) [`32875f9`](https://github.com/curvenote/curvenote/commit/32875f964b4e3ce32c4a843ac062717777c2c67e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add separate SYSTEM_SERVICE system role

- Updated dependencies [[`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`b3f163e`](https://github.com/curvenote/curvenote/commit/b3f163e48e63f1da68a028387c84c345bc99fa1b), [`9b252f7`](https://github.com/curvenote/curvenote/commit/9b252f7246b13ccd6f39dd22e0e16da475c8272e), [`dbd46ba`](https://github.com/curvenote/curvenote/commit/dbd46bad59784b91ce706f74bd6d16be9b26dda5), [`86ba389`](https://github.com/curvenote/curvenote/commit/86ba3890e1921bfaa0eb39963d6c607f0358a90c), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`d9bdaf3`](https://github.com/curvenote/curvenote/commit/d9bdaf35369c330ae230f32301670e569f7229f7), [`4d4cdf9`](https://github.com/curvenote/curvenote/commit/4d4cdf9ba432cea9f5d8f6efc32dca4b1dde68fd), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`fa99ddf`](https://github.com/curvenote/curvenote/commit/fa99ddf09b0ccee30ffcf64191865aace53731ad), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912), [`a8a5f25`](https://github.com/curvenote/curvenote/commit/a8a5f2572865c1416fa7ab43e816d0f9fbe6f247), [`ddffbe1`](https://github.com/curvenote/curvenote/commit/ddffbe181b85720bed153a87d7a943243f355a99), [`99c891c`](https://github.com/curvenote/curvenote/commit/99c891ca8f404c800595fa0a0ccc2149a873bb46), [`8809f35`](https://github.com/curvenote/curvenote/commit/8809f35c186077f79a2f1cc4e435dd271709c2d0), [`296f7ee`](https://github.com/curvenote/curvenote/commit/296f7ee2664f475efcb8082680d0adfdb3a8b912)]:
  - @curvenote/scms-core@0.24.0
  - @curvenote/scms-db@0.24.0

## 0.23.0

### Minor Changes

- [#982](https://github.com/curvenote/curvenote/pull/982) [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add cron-backed platform automation for scheduled jobs and check retries. This introduces CronJob schema and admin UI, scoped cron callback authentication, scheduled job promotion, cron-driven queue drain, queue pause/resume controls, CheckServiceRun retry columns, and related job-queue hardening for automated execution.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add scope-gated submit-to-site from the work details page. Users with `app:works:submit-to-site` can pick a work version and submit to an available SCMS site from the Submitted to bar; others see guidance with a link to contact support for early access.

- [#980](https://github.com/curvenote/curvenote/pull/980) [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Set `WorkVersion.contains` on every version create path and merge labels into `Work.contains` via shared `resolveVersionContains` / `mergeWorkContains` helpers.

### Patch Changes

- Updated dependencies [[`c815443`](https://github.com/curvenote/curvenote/commit/c815443cda6ec2f0f6e9d2547f3c257d709b56ce), [`a01a2b6`](https://github.com/curvenote/curvenote/commit/a01a2b6b6063a494cd6e017290c02f5560ee8f8f), [`9848bab`](https://github.com/curvenote/curvenote/commit/9848bab45b66aeb61599c019e25803f504cb75d2), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`66f929c`](https://github.com/curvenote/curvenote/commit/66f929cd87d97ee248a12ee0a826d7345449efcf), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240), [`b73c4d6`](https://github.com/curvenote/curvenote/commit/b73c4d6b5ead5cfa1d9fba5c1febfd152d693240)]:
  - @curvenote/scms-core@0.23.0
  - @curvenote/scms-db@0.23.0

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

- Updated dependencies [[`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc), [`8532017`](https://github.com/curvenote/curvenote/commit/85320170f6160eae9933609085439eaddfb411bc)]:
  - @curvenote/scms-db@0.22.2
  - @curvenote/scms-core@0.22.2

## 0.22.1

### Patch Changes

- Updated dependencies [[`30620e8`](https://github.com/curvenote/curvenote/commit/30620e8d66a2c77d0792ca9dab3eeaebc1f226fc), [`2faf9f0`](https://github.com/curvenote/curvenote/commit/2faf9f02ef08f2e21542f7e88b1af2c4da8084a7), [`0e03393`](https://github.com/curvenote/curvenote/commit/0e03393d823fd60a244023c24f4f557e85a00b82)]:
  - @curvenote/scms-core@0.22.1
  - @curvenote/scms-db@0.22.1

## 0.22.0

### Patch Changes

- [#958](https://github.com/curvenote/curvenote/pull/958) [`1ca8aa0`](https://github.com/curvenote/curvenote/commit/1ca8aa083aad3aca0ac922c75dbaa994f2f4fbc9) Thanks [@fwkoch](https://github.com/fwkoch)! - Unpublish on etl re-register

- [#964](https://github.com/curvenote/curvenote/pull/964) [`e8c6279`](https://github.com/curvenote/curvenote/commit/e8c6279b4fd9e194223ffae53b807efade98798d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Defensive changes on published work lookup for different slug and id shapes

- [#960](https://github.com/curvenote/curvenote/pull/960) [`b344f8b`](https://github.com/curvenote/curvenote/commit/b344f8b6ac8c9ea88fc48906f0774a5b4b979937) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Replace the internal job dispatch transport with **Supabase pgmq** as the single queue (no provider abstraction / mock queue): enqueue via `pgmq.send`, drain via `POST /v1/jobs/push-to-drain`. The enqueue wake is fired by Postgres itself — a `pg_net` `AFTER INSERT` trigger on `pgmq.q_job` calls push-to-drain — so the app does not self-call push-to-drain after enqueue; `pg_cron` remains the 30-second backup. Because the wake comes from the database, `"_JobQueueDrainConfig"` must be populated for jobs to drain promptly.

  Add pgmq **dead-lettering**: when a message's `read_ct` exceeds `MAX_JOB_QUEUE_DELIVERY_ATTEMPTS`, the drain archives it to `pgmq.a_job`, handles the terminal transport failure (including `JOB_FAILED_DEFAULT` cleanup when appropriate), and stops redelivering it, so a poison message can never block the queue.

  Add a **Queues** tab to the **System → Jobs** admin page (`/app/system/jobs?tab=queues`) to manage the drain config without raw SQL: save the drain endpoint, push `api.queueConsumerSecret` into `"_JobQueueDrainConfig"`, see whether the stored secret matches app-config, and view a live tail of pending/in-flight pgmq messages. Backed by `peekJobQueue()` and server helpers (`getJobQueueDrainStatus`, `setJobQueueDrainUrl`, `pushJobQueueDrainSecretFromConfig`, `getJobQueueTail`). The tab also gains a **Drain now** button that processes up to 10 messages in-process (bypassing the `pg_net`/HTTP wake) for manual backlog recovery and testing.

  The local-dev and test database seeds auto-populate `"_JobQueueDrainConfig"` from app-config (`api.url` + `api.queueConsumerSecret`), so `bun run dev:db:reset` / `bun run test:db:reset` no longer require a manual trip to the Queues tab after each reset. The seed realigns the stored secret with app-config while preserving any custom drain url.

  Local development runs the same pgmq + `pg_net` stack as staging/prod. The local Docker Postgres is built from `docker/postgres/Dockerfile` (postgres:16 + pgmq + pg_net + pg_cron), and the dev seed targets `api.tasksCallbackUrl` (`host.docker.internal`) so the `pg_net` enqueue-wake fired inside the container reaches the dev server on the host. The image binds the `pg_net` and `pg_cron` background workers to the `journals` db (`pg_net.database_name` / `cron.database_name`) — without this the workers attach to the default `postgres` db and silently never drain the `journals` queue. **Requires a one-time local rebuild:** `bun run db:rebuild` then `bun run dev:db:reset`.

  `send` honors the dispatch `idempotencyKey` (the `job_id`). Because pgmq has no native idempotency, it skips the enqueue when a message for the same job is already pending or in-flight in `pgmq.q_job`, serialized by a transaction-scoped advisory lock keyed on the job id. This prevents a retried enqueue (e.g. a client retry of `POST /v1/jobs` with the same `id`, where `ensureJobRow` already skipped the insert) from adding a second pgmq message and letting two drains run the same job concurrently.

- Updated dependencies [[`5bf11b9`](https://github.com/curvenote/curvenote/commit/5bf11b9b65b9b623675994a73571b03fa2eeb945)]:
  - @curvenote/scms-core@0.22.0
  - @curvenote/check-definitions@0.16.5
  - @curvenote/scms-db@0.22.0

## 0.21.0

### Patch Changes

- [#945](https://github.com/curvenote/curvenote/pull/945) [`71a32de`](https://github.com/curvenote/curvenote/commit/71a32de6e318642bad1e02cc616d59ef0b51e878) Thanks [@fwkoch](https://github.com/fwkoch)! - Handle re-extracted articles on etl endpoint

- [#948](https://github.com/curvenote/curvenote/pull/948) [`83d0a94`](https://github.com/curvenote/curvenote/commit/83d0a949d5ed4fd693ba9e39af4d1b63230072ed) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Optimizing query on main published article API route

- Updated dependencies [[`0f7463a`](https://github.com/curvenote/curvenote/commit/0f7463a14ad30824def89d97259a1b4289b04baa)]:
  - @curvenote/scms-core@0.21.0
  - @curvenote/scms-db@0.21.0

## 0.20.2

### Patch Changes

- [#938](https://github.com/curvenote/curvenote/pull/938) [`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend free-text search on the public works listing (`GET /v1/sites/:siteName/works?q=...`) to match affiliation names from `WorkVersion.metadata['frontmatter.myst'].affiliations`.
  - **Index:** add `work_version_affiliations_search_text(metadata)` GIN trigram index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe), extracting each affiliation's `name` (with `institution` fallback).
  - **Query:** add an `OR` branch to `dbSearchSubmissionIds` alongside existing title, author, and DOI predicates; omit the affiliation branch when every query token is a common boilerplate stopword (university, department, school, etc.).
  - **Tests:** integration coverage for Harvard/Wyss-style affiliation metadata; unit tests for the extractor and stopword gate.

  ***

- [#940](https://github.com/curvenote/curvenote/pull/940) [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up site DOI resolution under load (`GET /v1/sites/:siteName/doi/:first/:second`).
  - **Query:** start from btree-backed `WorkVersion.doi` / `Work.doi` equality, join to published `SubmissionVersion` rows scoped by `site_id`, then hydrate the DTO by primary key — avoids Prisma `OR` duplicating `WorkVersion` joins and rooting the plan at `SubmissionVersion`.
  - **Index:** partial `(work_version_id, date_created DESC) WHERE status = 'PUBLISHED'` via `CREATE INDEX CONCURRENTLY` for the latest-published probe after DOI lookup.
  - **Index:** `WorkVersion.work_id` btree (`20260610160000`) so the Work-level DOI fallback probes versions by FK instead of seq-scanning the table.
  - **Query:** Work-level DOI branch uses `work_id IN (SELECT … FROM Work WHERE doi = ?)` so the planner can use `WorkVersion_work_id_idx`.

- [#943](https://github.com/curvenote/curvenote/pull/943) [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sites UI improvements

- [#936](https://github.com/curvenote/curvenote/pull/936) [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Speed up exact subject filtering on the public works listing (`GET /v1/sites/:siteName/works?subject=...`).
  - **Index:** add `work_version_subject_normalized(metadata)` expression index on `WorkVersion` via `CREATE INDEX CONCURRENTLY` (large-table safe) for case- and whitespace-insensitive equality on `metadata['frontmatter.myst'].subject`.
  - **Query:** rewrite `fetchSubmissionIdsBySubject` to start from matching work versions and join back through `SubmissionVersion` (status) to `Submission` (site), instead of scanning every submission on the site with an `EXISTS` subquery that evaluates JSON extraction per row.

- Updated dependencies [[`f3f91b8`](https://github.com/curvenote/curvenote/commit/f3f91b80cde2486071abdc21f7f2cdd288526985), [`bbdb72b`](https://github.com/curvenote/curvenote/commit/bbdb72b024095408a010b97172010ac45fecba36), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda), [`202f5b7`](https://github.com/curvenote/curvenote/commit/202f5b7a1b913e64e54e545099d2e1886032708a), [`dc9e4cd`](https://github.com/curvenote/curvenote/commit/dc9e4cded4d91502fa9a09e676adfe7f05655a2c), [`e871c3d`](https://github.com/curvenote/curvenote/commit/e871c3d918b09180684d732b6fcee245514d9cda)]:
  - @curvenote/scms-db@0.20.2
  - @curvenote/scms-core@0.20.2

## 0.20.1

### Patch Changes

- [#895](https://github.com/curvenote/curvenote/pull/895) [`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2) Thanks [@dependabot](https://github.com/apps/dependabot)! - Uniformly return version on public SiteWork endpoints

- [#926](https://github.com/curvenote/curvenote/pull/926) [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13) Thanks [@stevejpurves](https://github.com/stevejpurves)! - WorkVersion `subject` read from new frontmatter location

- [#932](https://github.com/curvenote/curvenote/pull/932) [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upload form and flow improvements

- [#933](https://github.com/curvenote/curvenote/pull/933) [`8cb7468`](https://github.com/curvenote/curvenote/commit/8cb74684248ba8ad05e8b15d455e475360bf5f89) Thanks [@fwkoch](https://github.com/fwkoch)! - Directly publish on etl endpoint

- Updated dependencies [[`ca501fc`](https://github.com/curvenote/curvenote/commit/ca501fc7a5da98692d483db8a5bc98d6f50d4ea2), [`94e9078`](https://github.com/curvenote/curvenote/commit/94e90780c1bd5fdcff575f5c06bacfef4ef26a13), [`0594630`](https://github.com/curvenote/curvenote/commit/05946301f9dcf369cef12870ea79022aafb069a8)]:
  - @curvenote/common@0.6.1
  - @curvenote/scms-core@0.20.1
  - @curvenote/check-definitions@0.16.3
  - @curvenote/cdn@0.6.1
  - @curvenote/scms-db@0.20.1

## 0.20.0

### Minor Changes

- [#918](https://github.com/curvenote/curvenote/pull/918) [`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Return a `versions` summary array (submission version id, primary `v{n}` tag, date, and all tags) from the site DOI endpoint (`GET /v1/sites/:site/doi/:first/:second`). This lets clients render version navigation from a single request instead of a follow-up call to the submission `links.versions` listing. Adds a `pickVersionTag` helper and `SiteWorkVersionDTO` type to `@curvenote/common`.

- [#923](https://github.com/curvenote/curvenote/pull/923) [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add optional `subject` to `SiteWorkDTO`, populated from `WorkVersion.metadata['frontmatter.myst'].project.subject`. Exposed on all SiteWork API responses (works listing, DOI resolve, published work get, submission version get/list, previews). Subject is batch-fetched via a Postgres JSON-path query so the full metadata blob is not loaded into Node. The public works listing (`GET /v1/sites/:siteName/works`) accepts a `subject` query param for case-insensitive exact filtering; pagination links preserve it.

### Patch Changes

- [#921](https://github.com/curvenote/curvenote/pull/921) [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Optimise the site DOI endpoint (`GET /v1/sites/:site/doi/:first/:second`).
  - **Correctness:** the no-tag path is now scoped to the requesting site. Previously it resolved a DOI published on _any_ site, so a DOI could leak a work from a different site; it now 404s like the tag path.
  - **Indexes:** added btree indexes on `Work.doi`, `WorkVersion.doi`, and `SubmissionVersion.work_version_id` (the existing trigram GIN indexes only serve `LIKE`/search, and the FK was unindexed), so DOI equality lookups and the DOI→published-version join no longer sequential-scan.
  - **Query:** unified the tag and no-tag paths into a single `SubmissionVersion`-rooted lookup over a shared `where` builder, letting `ORDER BY date_created DESC` + `LIMIT 1` short-circuit at the first match.
  - **Payload:** a narrower select (`siteWorkDtoSelect`) drops the `submitted_by` → `User` join and the submission-version bookkeeping columns the DTO never reads; `formatSiteWorkDTO` now accepts the narrower `SiteWorkDtoInput` (existing callers pass a structural superset and are unaffected).
  - **Caching:** the route now sets Vercel cache headers — semi-static for successful lookups and a burst-protection preset for 404s — so the CDN absorbs repeat traffic (including DOI-scanner probes) instead of the origin/DB.

- Updated dependencies [[`93b9d35`](https://github.com/curvenote/curvenote/commit/93b9d35d3f9a33b97cbaca5ed6a86baa25ee54c4), [`3546673`](https://github.com/curvenote/curvenote/commit/3546673f19e16c07ac3f229bb5144b54ae9f5548), [`260dfd7`](https://github.com/curvenote/curvenote/commit/260dfd72a767833a3c76b3b7b21b0f15b9f61568), [`d3c9203`](https://github.com/curvenote/curvenote/commit/d3c92030cfd718b60d695f7510570a121819499c)]:
  - @curvenote/common@0.6.0
  - @curvenote/scms-core@0.20.0
  - @curvenote/scms-db@0.20.0
  - @curvenote/cdn@0.6.0
  - @curvenote/check-definitions@0.16.2

## 0.19.1

### Patch Changes

- [#915](https://github.com/curvenote/curvenote/pull/915) [`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Site service account beta

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improvements to HMR/DX

- [#910](https://github.com/curvenote/curvenote/pull/910) [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Rework of submissions listing for better performance over large listings

- Updated dependencies [[`f7a1741`](https://github.com/curvenote/curvenote/commit/f7a1741c0a6061fae719c6b6dc5808ebf7bbff1f), [`b83e516`](https://github.com/curvenote/curvenote/commit/b83e516d5a41f81ddb5ee68d9b03503c48b64c23), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df), [`20a6bea`](https://github.com/curvenote/curvenote/commit/20a6beae8abd86a5ae2c9c22d25435e23157c8df)]:
  - @curvenote/scms-core@0.19.1
  - @curvenote/scms-db@0.19.1

## 0.19.0

### Patch Changes

- [#904](https://github.com/curvenote/curvenote/pull/904) [`64a3746`](https://github.com/curvenote/curvenote/commit/64a37464b4883123090e4310c5d6e2a6c69c36b8) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Significant overhaul of the sites UI, and data access patterns. Remove the sites inbox and added a placeholder pending new UI/UX.

- [#901](https://github.com/curvenote/curvenote/pull/901) [`b21ff7d`](https://github.com/curvenote/curvenote/commit/b21ff7d0970dd4b5e5fba64278a014ebdeb39b8f) Thanks [@fwkoch](https://github.com/fwkoch)! - ELT endpoint for work registration

- [#907](https://github.com/curvenote/curvenote/pull/907) [`03834a3`](https://github.com/curvenote/curvenote/commit/03834a326320818fdc071bc0d4ef1e853038f441) Thanks [@stevejpurves](https://github.com/stevejpurves)! - small fix to pagination

- [#893](https://github.com/curvenote/curvenote/pull/893) [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3) Thanks [@fwkoch](https://github.com/fwkoch)! - Add tags to work and submission version metadata

- [#906](https://github.com/curvenote/curvenote/pull/906) [`3439f63`](https://github.com/curvenote/curvenote/commit/3439f63cb5ae73ee8ac7b7f7c5d8c03783cd34af) Thanks [@fwkoch](https://github.com/fwkoch)! - Remove work tags and canonical from etl

- [#903](https://github.com/curvenote/curvenote/pull/903) [`d9cf56a`](https://github.com/curvenote/curvenote/commit/d9cf56a8c9a40c0d70b56c46e67cde8c91e55714) Thanks [@fwkoch](https://github.com/fwkoch)! - Remove unnecessary extra query with take:4 from etl endpoint

- [#902](https://github.com/curvenote/curvenote/pull/902) [`e3070f2`](https://github.com/curvenote/curvenote/commit/e3070f2cf1a661a23481ab3183e4e8415eda065e) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Minimise db returns bu explicit minimal selects

- Updated dependencies [[`03834a3`](https://github.com/curvenote/curvenote/commit/03834a326320818fdc071bc0d4ef1e853038f441), [`790d919`](https://github.com/curvenote/curvenote/commit/790d919e1d7a8d0ec881eff9c2a5ca03e28732f3)]:
  - @curvenote/scms-core@0.19.0
  - @curvenote/common@0.5.1
  - @curvenote/check-definitions@0.16.1
  - @curvenote/cdn@0.5.1
  - @curvenote/scms-db@0.19.0

## 0.18.0

### Minor Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Introduce `IStorageProvider` with GCS, Azure Blob, and S3 implementations; refactor storage backend and uploads; signed uploads expose `protocol` (`gcs-resumable` | `put`) for browser, tasks, and CLI; add `api.storage` config (legacy GCS keyfile still supported).

### Patch Changes

- [#891](https://github.com/curvenote/curvenote/pull/891) [`3e4de74`](https://github.com/curvenote/curvenote/commit/3e4de74556aaacbec9908bc05eb27d6323261e9f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - By default, draft submissions are not listed

- [#830](https://github.com/curvenote/curvenote/pull/830) [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Works register CLI path and related API routes/loaders; submission listing and version flows; site advanced settings for service accounts and personal access tokens.

- Updated dependencies [[`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56), [`172c4f1`](https://github.com/curvenote/curvenote/commit/172c4f16d506a785e30071ee4d9f538008790a56)]:
  - @curvenote/check-definitions@0.16.0
  - @curvenote/common@0.5.0
  - @curvenote/cdn@0.5.0
  - @curvenote/scms-core@0.18.0
  - @curvenote/scms-db@0.18.0

## 0.17.1

### Patch Changes

- Updated dependencies [[`bfb48cc`](https://github.com/curvenote/curvenote/commit/bfb48cc7ae25d98236e2443dd014c8a887b3b0a0)]:
  - @curvenote/scms-core@0.17.1
  - @curvenote/cdn@0.4.3
  - @curvenote/check-definitions@0.15.2
  - @curvenote/common@0.4.3
  - @curvenote/scms-db@0.17.1

## 0.17.0

### Minor Changes

- [#878](https://github.com/curvenote/curvenote/pull/878) [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed redundant REVIEWER and AUTHOR site roles

- [#878](https://github.com/curvenote/curvenote/pull/878) [`8e59ea2`](https://github.com/curvenote/curvenote/commit/8e59ea2a96d2512619a5628aacb62fb7a05fd7fd) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding MEMBER site role and moving SUBMITTER to a more restricted scope set only allowing new submissions and submission updates

- [#875](https://github.com/curvenote/curvenote/pull/875) [`47bd2a2`](https://github.com/curvenote/curvenote/commit/47bd2a24fb02cd16264263f97aeb34f32586df89) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removal of EDITOR role

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.17.0
  - @curvenote/scms-db@0.17.0

## 0.16.3

### Patch Changes

- Updated dependencies []:
  - @curvenote/check-definitions@0.15.1
  - @curvenote/scms-core@0.16.3
  - @curvenote/scms-db@0.16.3

## 0.16.2

### Patch Changes

- [#830](https://github.com/curvenote/curvenote/pull/830) [`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Removed the `pages` configuration options in favor of a `stringReplacement` dict for term replacement that can work with other dynamic content changes in the client more easily

- Updated dependencies [[`d3978f1`](https://github.com/curvenote/curvenote/commit/d3978f16d4b0a839fa3476eec2b90ff2543b01f9)]:
  - @curvenote/scms-core@0.16.2
  - @curvenote/check-definitions@0.1.3
  - @curvenote/scms-db@0.16.2

## 0.16.1

### Patch Changes

- Updated dependencies [[`cb2bd34`](https://github.com/curvenote/curvenote/commit/cb2bd348a95271abc22fc381277b6b4c3cb0e331)]:
  - @curvenote/scms-core@0.16.1
  - @curvenote/scms-db@0.16.1

## 0.16.0

### Minor Changes

- [#849](https://github.com/curvenote/curvenote/pull/849) [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding the `checks-relay` service and it's supporting packages

- [#859](https://github.com/curvenote/curvenote/pull/859) [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving system roles to the database and enabling system admins to update these dynamically. This is a step towards integrating roless into a single consistent RBAC patterns, although further change will be required this step enables manual maigrations and role level feature flag implementation accross all user accounts

### Patch Changes

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Suppress server `Context.trackEvent` for browser GET/HEAD data loads (`Sec-Fetch-Dest: empty`), including React Router single-fetch revalidation and polling-style fetches. Add `EventOptions.forceTrackPolls` to opt back in. Rely on the shared guard from the work layout loader instead of a route-local check.

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Allow setting authors immedately on new drafts

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix malformed `/app//<path>` URLs when navigation item paths are configured with a leading slash. `resolveAccessibleDefaultRoute` now returns nav paths without leading or trailing slashes so the `/app` landing loader can safely concatenate `'/app/' + target`, and `PrimaryNav` normalizes the path the same way when building `NavLink` destinations, so redirects and rendered nav links stay in sync.

- [#841](https://github.com/curvenote/curvenote/pull/841) [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a loopback job for pubsub and dispatch system testing

- [#842](https://github.com/curvenote/curvenote/pull/842) [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Adding defensive early rejection and 404 caching on key routes

- [#853](https://github.com/curvenote/curvenote/pull/853) [`8beebc6`](https://github.com/curvenote/curvenote/commit/8beebc6f48492661fa8585cf3f1f1a9f3d5c81ec) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Restrict iframes and add CSP in report mode

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Fix `withAppScopedContext` silently redirecting instead of throwing 401 when `{ redirect: true }` is not set.

- [#842](https://github.com/curvenote/curvenote/pull/842) [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Titles for videos are optional

- [#860](https://github.com/curvenote/curvenote/pull/860) [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Scope structure and enforcement changes around works

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding finer grains scopes to scms app

- [#855](https://github.com/curvenote/curvenote/pull/855) [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Allow extensions to expose defined scopes over ServerExtension interface

- Updated dependencies [[`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`a11ab4f`](https://github.com/curvenote/curvenote/commit/a11ab4f3c17518899903d86afa1536b005843d43), [`fa79c02`](https://github.com/curvenote/curvenote/commit/fa79c02ccaf041ab9703638ae6a85e1ec878dfd7), [`6f63f5e`](https://github.com/curvenote/curvenote/commit/6f63f5ec90252a871aa850d1393526692af20c9a), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bee3418`](https://github.com/curvenote/curvenote/commit/bee3418d23a820b9d2343fd43332cf19fc71c245), [`d9214cb`](https://github.com/curvenote/curvenote/commit/d9214cb5218657750f6c2f28ecb469cafd54eb0d), [`cce3d6a`](https://github.com/curvenote/curvenote/commit/cce3d6a4a0e99ab266bac9c38405636b867c799a), [`a3123a4`](https://github.com/curvenote/curvenote/commit/a3123a4efd088d78c28a5a10bbd1f6fb35aca76d), [`087bb79`](https://github.com/curvenote/curvenote/commit/087bb79435b44d4d166cd8f9904d98845e564adf), [`1828a5a`](https://github.com/curvenote/curvenote/commit/1828a5a9c59cc081062105a8ef5836a75e9e4b63), [`8d52b54`](https://github.com/curvenote/curvenote/commit/8d52b5486dda7e70cbe65d6e4d68e9186d10907f), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236), [`bbea5b0`](https://github.com/curvenote/curvenote/commit/bbea5b019583bcccaf05a7ea3419c8518be4a236)]:
  - @curvenote/scms-core@0.16.0
  - @curvenote/scms-db@0.16.0

## 0.15.6

### Patch Changes

- [`26a0cf2`](https://github.com/curvenote/curvenote/commit/26a0cf21061b72c8544efcad4add5d8c4f95a309) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Added dispatch endpoints and reorganised backend job handling code

- [#836](https://github.com/curvenote/curvenote/pull/836) [`f9911d7`](https://github.com/curvenote/curvenote/commit/f9911d7a6fac6669d76e46850f2529d4e3280cbe) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add dispatch endpoints and setup for pubsub

- Updated dependencies []:
  - @curvenote/scms-core@0.15.6
  - @curvenote/scms-db@0.15.6

## 0.15.5

### Patch Changes

- [#828](https://github.com/curvenote/curvenote/pull/828) [`3f9d0ae`](https://github.com/curvenote/curvenote/commit/3f9d0aebde855ab9df12e020f12f01b16a52928d) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving the package sent with the analytics.identify call to include roles and scopes. Updating the user via identify when the user's settigns are changed by the platform administrator

- [#831](https://github.com/curvenote/curvenote/pull/831) [`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Moving schemas to central location

- [#814](https://github.com/curvenote/curvenote/pull/814) [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Adding BlueSky auth provider

- [#803](https://github.com/curvenote/curvenote/pull/803) [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving links in all slack messages

- Updated dependencies [[`010d781`](https://github.com/curvenote/curvenote/commit/010d7818a46e7265b47ca1959154901ccc79549c), [`a350156`](https://github.com/curvenote/curvenote/commit/a35015615fa37b752938ea93e02a066584740414), [`3025543`](https://github.com/curvenote/curvenote/commit/302554357f2233caad98fd9d28dfe7cad82397e1)]:
  - @curvenote/scms-core@0.15.5
  - @curvenote/scms-db@0.15.5

## 0.15.4

### Patch Changes

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Surface inbound email processing errors and warnings

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Improving content in slack pings to include clickable links

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Show html message bodies for outgoing emails

- [#825](https://github.com/curvenote/curvenote/pull/825) [`a29cfa7`](https://github.com/curvenote/curvenote/commit/a29cfa7938153ca8979d71e479a7c8821d046a34) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Add a slack ping type for inbound emails

- Updated dependencies []:
  - @curvenote/scms-core@0.15.4
  - @curvenote/scms-db@0.15.4

## 0.15.3

### Patch Changes

- [#823](https://github.com/curvenote/curvenote/pull/823) [`2c4308c`](https://github.com/curvenote/curvenote/commit/2c4308c5e40da28044f7528728a09804b4cff166) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Return min client version in v1/config

- [#822](https://github.com/curvenote/curvenote/pull/822) [`6d5955f`](https://github.com/curvenote/curvenote/commit/6d5955f55f20b306703d0a387ae930c9a3c19a69) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Increase min client version to v0.14.2

- Updated dependencies []:
  - @curvenote/scms-core@0.15.3
  - @curvenote/scms-db@0.15.3

## 0.15.2

### Patch Changes

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Improve account linking toasts

- [#815](https://github.com/curvenote/curvenote/pull/815) [`a968b29`](https://github.com/curvenote/curvenote/commit/a968b2914ea2d7c4590083eb696100d00024cfa1) Thanks [@fwkoch](https://github.com/fwkoch)! - Invalidate oauth2 cookies

- Updated dependencies [[`0549478`](https://github.com/curvenote/curvenote/commit/0549478873a8ba42f31fda6a013b63c0c156169d), [`f1b4256`](https://github.com/curvenote/curvenote/commit/f1b425684e1f7c8d59c8a584dffe0be562447e6d)]:
  - @curvenote/scms-core@0.15.2
  - @curvenote/scms-db@0.15.2

## 0.15.1

### Patch Changes

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Linking/unlinking toasts

- [#807](https://github.com/curvenote/curvenote/pull/807) [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297) Thanks [@fwkoch](https://github.com/fwkoch)! - Allow old token issuers

- Updated dependencies [[`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297), [`5551b3d`](https://github.com/curvenote/curvenote/commit/5551b3dfb91f565e21eeb09df59a924c65c58297)]:
  - @curvenote/scms-core@0.15.1
  - @curvenote/scms-db@0.15.1

## 0.15.0

### Minor Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Sugnififcant updgrade to support extension checks interfaces and new SCMS Work degigns

### Patch Changes

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Activity feeds for Export to PDF and Start CHECKS; centralized activity type labels
  - **scms-db**: New activity types `EXPORT_TO_PDF_STARTED` and `CHECK_STARTED` (Prisma schema + migration).
  - **scms-server**: `createWorkActivity()` for work-scoped timeline activities.
  - **scms-core**: `ACTIVITY_TYPE_LABELS`, `getActivityTypeLabel()`, and `formatCheckKind()` for shared activity labels; used by sites and platform.
  - **scms-sites-ext**: Activity feed uses `getActivityTypeLabel` from scms-core (removed local `ACTIVITY_TYPES`).
  - **scms**: Work details timeline logs Export to PDF and Check started activities; timeline uses `getActivityTypeLabel` from scms-core.

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Adding a github oauth2 auth module

- [#800](https://github.com/curvenote/curvenote/pull/800) [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Inlining url signing codde previously provided by @curvenote/cdn

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Add editor account creation on signup

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - Add signin/signup from submission forms

- [#775](https://github.com/curvenote/curvenote/pull/775) [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72) Thanks [@fwkoch](https://github.com/fwkoch)! - New form UI

- Updated dependencies [[`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`e130200`](https://github.com/curvenote/curvenote/commit/e13020083be977f65a7911c608876c06dbdb9d72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72), [`548f272`](https://github.com/curvenote/curvenote/commit/548f272cc3edb0d30a8de810c3f39ad47c0f1a72)]:
  - @curvenote/scms-db@0.15.0
  - @curvenote/scms-core@0.15.0
  - @curvenote/common@0.4.0
  - @curvenote/cdn@0.4.0

## 0.14.4

### Patch Changes

- Updated dependencies []:
  - @curvenote/scms-core@0.14.4
  - @curvenote/scms-db@0.14.4

## 0.14.3

### Patch Changes

- [`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Force package bump because of CI release failure on 0.14.2

- Updated dependencies [[`34afcc7`](https://github.com/curvenote/curvenote/commit/34afcc7dd6b165f50b0e956b75230dfc1c03e998)]:
  - @curvenote/scms-core@0.14.3
  - @curvenote/scms-db@0.14.3

## 0.14.2

### Patch Changes

- Updated dependencies [[`ac62dd3`](https://github.com/curvenote/curvenote/commit/ac62dd3ea84be2609acef0519ea2ba8080a2533c)]:
  - @curvenote/scms-core@0.14.2
  - @curvenote/scms-db@0.14.2

## 0.14.1

### Patch Changes

- [#778](https://github.com/curvenote/curvenote/pull/778) [`89be77d`](https://github.com/curvenote/curvenote/commit/89be77de9d7a3fd47618d24393cd23ff98423aa1) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Simplified the magic link functionality

- [#762](https://github.com/curvenote/curvenote/pull/762) [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090) Thanks [@fwkoch](https://github.com/fwkoch)! - 📋 Basic forms for submissions to sites, site admin facing so far.

- [#773](https://github.com/curvenote/curvenote/pull/773) [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extend the ExtensionTask interfaces include optional scopes. Implement a function that can retreive available scoped tasks based on app configuration and current user scopes

- Updated dependencies [[`14db863`](https://github.com/curvenote/curvenote/commit/14db86352774df714a757b79be6b14491aaf4f5a), [`d03740b`](https://github.com/curvenote/curvenote/commit/d03740b7eafaa0d457d71c2ab2c019ff27624090), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`e8abe8f`](https://github.com/curvenote/curvenote/commit/e8abe8f1ba10da9b6ea4d8312918b516f216b9d4), [`5e288f6`](https://github.com/curvenote/curvenote/commit/5e288f60e542aaf07b6823380199503f14e0e025)]:
  - @curvenote/scms-core@0.14.1
  - @curvenote/scms-db@0.14.1

## 0.14.0

### Minor Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Upgrade to Prisma ORM v7

### Patch Changes

- [#769](https://github.com/curvenote/curvenote/pull/769) [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Extending app-config.schema to allow database DB certificate to be specified, prisma client functions now accept this string as an optional argument

- Updated dependencies [[`198d139`](https://github.com/curvenote/curvenote/commit/198d1393790a2a259d4c27036611f1117a2bdc94), [`97e5053`](https://github.com/curvenote/curvenote/commit/97e505314971983fe3a4d8c2c5844c7f29bfbed3), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0), [`4686252`](https://github.com/curvenote/curvenote/commit/46862529f0af22e6f079f5de177f67ed7bc7bbc0)]:
  - @curvenote/scms-core@0.14.0
  - @curvenote/scms-db@0.14.0

## 0.13.2

### Patch Changes

- [#764](https://github.com/curvenote/curvenote/pull/764) [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba) Thanks [@stevejpurves](https://github.com/stevejpurves)! - Outbound emails not logged as messages and introducing `$schema`s for JSON fields on the `Message` table entries

- [#766](https://github.com/curvenote/curvenote/pull/766) [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Added a configuration "Help" menu item to the primary navigation bar

- Updated dependencies [[`b423ca5`](https://github.com/curvenote/curvenote/commit/b423ca58429a279ce2589038d9fb5ae314893461), [`84fbc25`](https://github.com/curvenote/curvenote/commit/84fbc25be6b3b4aab07edb40ebf7a7dfa186c3ba), [`33f29c6`](https://github.com/curvenote/curvenote/commit/33f29c6841b1943a8780dde2de1306973db9b79a)]:
  - @curvenote/scms-core@0.13.2
