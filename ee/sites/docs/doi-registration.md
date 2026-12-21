# DOI registration and its jobs

How a Curvenote site registers a DOI at Crossref, which background jobs carry it, and where each piece lives.

## The pieces

Paths are relative to `ee/sites/src/` unless they start with a top-level folder.

- **Screens**: site setup at `routes/$siteName.doi/route.tsx` with its cards (`DoiSetup.tsx`, `DoiPrefixForm.tsx`,
  `DoiEligibleKindsCard.tsx`, `JournalSetup.tsx`, `DoiRoleAdminCard.tsx`), mounted at `/app/sites/:siteName/doi` by
  `routes.ts`; the DOI service panel at `admin/DoiServicePanel.tsx` with `admin/doiServiceAdmin.server.ts`.
- **Register DOI on a submission**: `routes/$siteName.submissions.$submissionId/` — `RegisterDoi.tsx`,
  `RegisterDoiDialog.tsx`, `DoiRow.tsx`, the action in `doi.server.ts`, the view in `doiRegistration.server.ts`, and
  the JSON resource route `routes/$siteName.submissions.$submissionId.doi-status/route.ts` the row polls.
- **Clients**: Crossref in `backend/crossref/` (`client.server.ts` holds the HTTP plumbing and credentials, plus
  `deposit.server.ts` and `depositResult.server.ts`); the resolution service in `backend/doiService/`. XML in `backend/deposit/`.
- **Jobs**: `backend/jobs/` — `names.ts` (the four job types), `handler.server.ts` (payload, deposit load, completion
  helpers), `schedule.server.ts` (`insertJobRow`, `dispatchJob`), `backoff.ts`, `crossrefDeposit.server.ts`,
  `crossrefPoll.server.ts`, `doiServiceAdd.server.ts`, `failedJob.server.ts`, `crossrefCallback.server.ts`,
  `site.server.ts`, all registered through `getJobs()` in `server.ts`.
- **Shared runner**: `packages/scms-server/src/backend/jobs/` — `enqueue/ensureJobRow.server.ts`,
  `enqueue/dispatchJob.server.ts` (mints the handshake token), `enqueue/promoteScheduledJobs.server.ts`,
  `run/processJobMessage.server.ts`, `run/runHandler.server.ts`, `run/onJobTerminal.server.ts`. The queue is Supabase
  pgmq (`enqueue/pgmq/`), woken by `POST /v1/jobs/push-to-drain`; see `platform/scms/docs/jobs.md`. The cron tick route
  (`platform/scms/app/routes/api/v1.cron.tick/route.tsx`) runs due `CronJob` rows, and the per-minute sweep
  posts `POST /v1/jobs/promote-scheduled`, which promotes SCHEDULED rows to QUEUED.
- **Crossref callback**: `routes/crossref.callback/route.ts` at `/crossref/callback` (not under `/v1`). It only brings
  a scheduled poll forward; see `crossref-callbacks.md` in this folder.

## The life of a registration

1. The Register action (`routes/$siteName.submissions.$submissionId/doi.server.ts`) calls `startRegistration`
   (`backend/registration/start.server.ts`): it checks eligibility, assembles the XML and writes it to the private
   bucket, then commits in one transaction (`backend/registration/commit.server.ts`) a `DoiRegistration` SUBMITTING, a
   `DoiDeposit` PENDING, a QUEUED `CROSSREF_DEPOSIT` row and the activity. Dispatch happens after the commit; if it
   throws, the attempt fails with `dispatch_failed` and the action answers 503 `not_queued`.
2. `insertJobRow` (`backend/jobs/schedule.server.ts`) also inserts a BLOCKED `DOI_DEPOSIT_FAIL` dependent
   (`trigger_on: 'failure'`) beside every deposit and poll job, so a failed job never leaves its attempt open.
3. `CROSSREF_DEPOSIT` posts the XML. Received → the deposit goes QUEUED and the first `CROSSREF_POLL` is inserted
   SCHEDULED in the same transaction (not dispatched, which could be lost). A retryable Crossref answer (no status,
   429, 5xx) reschedules the same attempt; anything else fails it.
4. `CROSSREF_POLL` reads Crossref's `submissionDownload`. A processed result settles the attempt through
   `applyDepositResult`; `queued`, unknown, or any error schedules the next poll.
5. `backend/jobs/backoff.ts`: deposit retries at 1, 2, 5, 10, 30 then 60 minutes; polls at 1 minute ten times, then 2,
   2, 5, 5, 10, 30, then 60; one minute is the floor. `HORIZON_HOURS = 72` from `DoiDeposit.date_created`: past it a
   retryable answer fails the attempt instead of rescheduling (`no_deposit_after_horizon`, `no_result_after_horizon`).
6. Crossref `success` or `warning` → deposit SUCCEEDED, registration REGISTERED, `Submission.doi` set exactly once,
   and a SCHEDULED `DOI_SERVICE_ADD`. Crossref `failure` → deposit FAILED with Crossref's own message and registration
   FAILED (`backend/registration/result.server.ts`).
7. `DOI_SERVICE_ADD` has no horizon — the DOI already exists at Crossref. A retryable answer reschedules indefinitely,
   with a Slack alert at attempt 6 and another when it lands. Only a rejection, an existing record pointing elsewhere,
   or a site with no domain make the job FAILED.
8. **COMPLETED vs FAILED** (`backend/jobs/handler.server.ts`): a failed attempt (`completeFailedAttempt`) and a
   reschedule (`completeRescheduled`) both end the job COMPLETED, because a FAILED job would start `DOI_DEPOSIT_FAIL`
   against an attempt already settled, or one the next job owns. `fail()` is for a missing deposit row or a stuck add.

**How a failure reaches the UI.** `DoiDeposit.error` holds either one of the nine codes listed in
`backend/registration/failure.ts` (`crossref_rejected`, `site_credentials_rejected`, `dispatch_failed`,
`internal_error`, …) or Crossref's own rejection text. `describeDoiFailure(error)` maps a known code to a heading,
summary parts and an optional folded detail; an unrecognized string is shown as Crossref's words.
`doiRegistration.server.ts` and `detail.format.server.ts` call it, `DoiRow.tsx` renders it, `doi-status` is polled to
refresh it. Refusals that create no attempt come from `backend/registration/errors.ts` as `{ ok: false, status, code,
error }`, returned by the action as `{ error }` with that status.

**Logging and message rules.** Job handlers log `[doi-job] <jobId> <message>`; `start.server.ts` logs `[doi]`; the
callback route logs `[crossref-callback]`. `complete` uses `console.log`, while `completeFailedAttempt`,
`completeRescheduled` and `fail` use `console.error`. An error's message never goes into a job message:
`doiServiceAdd.server.ts` uses `errorName(error)` (the name only — a database error's message can carry query
arguments), and both clients name a failed request with `fetchFailureName(e)` from `backend/fetchFailure.ts`, which
returns `TypeError (ENOTFOUND)` style text, never the message, which would repeat the URL or body. Crossref
credentials never appear in error text.

## Config it depends on

- `app.extensions.sites.crossref`: `host`, `depositorEmail`, `password`, `prefix`, `role`, `resourceUrlBase`, and
  `allowTestHost`, which `test.crossref.org` needs. Read by `crossrefCredentialsFromConfig`. Missing, the Register
  action answers 500 "DOI registration is not configured on this deployment."; inside a job it throws, the job FAILS,
  and `DOI_DEPOSIT_FAIL` fails the attempt as `internal_error`.
- `app.extensions.sites.doiService`: `url` (origin and path only) and `token`, read by `doiServiceFromConfig`.
  Missing, `DOI_SERVICE_ADD` keeps rescheduling and alerts Slack at attempt 6: the DOI is registered at Crossref but
  does not resolve.
- `api.cron.secret`: the bearer for `POST /v1/cron/tick`. Not set, the route answers 401 and logs `[cron/tick]
refused: api.cron.secret is not set, so no scheduled job runs` — nothing SCHEDULED is ever promoted, so
  registrations sit in SUBMITTING until the horizon. Also used: `api.handshakeIssuer` and `api.handshakeSigningSecret`
  (job dispatch), `api.queueConsumerSecret` (drain), `api.submissionsServiceAccount.id` (a job's activity author).

## Eligibility, and how it is tested

- The site needs a `SiteDoiConfig` with status ACTIVE and must not be private (`start.server.ts`).
- A site's journal (`SiteDoiContainer`) has a title-level DOI, one or two ISSNs, or both; at least one is required
  (`backend/doi/journal.server.ts`). A journal with no DOI is deposited without `doi_data` in its `journal_metadata`
  (`backend/deposit/journal.ts`). Saving a journal whose ISSN Crossref already has (`/journals/{issn}`, with its title
  DOIs from `/works?filter=issn:…,type:journal`) must match one of Crossref's records for it, or the save is refused
  with those records as `matches`, which the dialog offers instead.
- Each Submission Kind carries `doi_content_type`: `PREPRINT`, or `JOURNAL_ARTICLE` once the site has a journal
  (`backend/doi/contentTypes.ts`; the mapping is edited through `backend/doi/kinds.server.ts` and the DOI screen). A
  kind without one is not eligible — `kindNotEligibleMessage` in `backend/deposit/mapper.ts`.
- The submission must be published, not mid-unpublish, and have no DOI of its own. A retry keeps its DOI unless the
  prefix or the content type changed. Collections play no part in DOI eligibility. The other blocking issues (no web version, no
  journal, no site URL, no title, unanswered author types) come from `backend/deposit/mapper.ts` and
  `backend/deposit/assemble.server.ts`.
- The deposit's batch head names the prefix owner as registrant (`prefixOwner` in `backend/doi/owner.ts`, set in
  `backend/deposit/mapper.ts`): Curvenote's prefix gives `Curvenote Inc.`, a Site's own prefix gives its stored prefix
  owner name. An own prefix with no stored owner leaves the registrant out, so Crossref's default stays.
- A preprint deposit names the Site, by its title, as the posting server in `<institution>` after `posted_date`
  (`backend/deposit/mapper.ts`). A Site with no title leaves the element out. A Journal Article deposit has no such
  element.
- About twenty vitest specs sit next to the code in `backend/jobs/`, `backend/registration/`, `backend/doi/` and
  `backend/doiService/`; the `*.http.spec.ts` files drive a handler through the real Crossref HTTP client against a
  stubbed `fetch` and the fixtures in `backend/crossref/fixtures/`, and the callback route has
  `routes/crossref.callback/route.spec.ts`. Run with `bun run --filter @curvenote/scms-sites-ext test`.
