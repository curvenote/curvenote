# PostHog analytics

PostHog is optional. With no `analytics.posthog.projectToken` configured the SCMS loads nothing, sends
nothing and runs as before.

## Configuration

Under `analytics.posthog` in the app config. The same shape as the themes.

| Option | File | Default | Meaning |
| --- | --- | --- | --- |
| `projectToken` | secrets | none | The project's `phc_` token. Setting it turns PostHog on. It is sent to the browser. |
| `apiHost` | main | `https://us.i.posthog.com` | Ingestion host, or a capture proxy such as Pluto. |
| `appName` | main | `scms-app` | The `app` property on browser events. |
| `apiName` | main | `scms-api` | The `app` property on server-side events. |
| `environment` | main | not sent | `development`, `staging` or `production`. The `environment` property on every browser and server event. |

```yaml
# main file
analytics:
  posthog:
    apiHost: https://pluto.curvenote.example
    appName: scms-app
    apiName: scms-api
    environment: staging
```

```yaml
# secrets file
analytics:
  posthog:
    projectToken: phc_...
```

Development and staging share the Curvenote Dev PostHog project and token; production uses the Curvenote
project. Set `environment` in every deployment's config, because it is what separates local development and
staging traffic from production in a shared project.

## What is captured

**Browser** (`app=scms-app`): page views and navigation, autocapture, exceptions and session replay, as
configured by the PostHog project's own remote config. Signed-in users are identified by their user id and
reset on sign out. Replay is paused under `/app/system/*`, and the one-time "Copy Token Now" box has
`ph-no-capture`. Turning replay on is a PostHog project setting, not an SCMS setting.

**Server** (`app=scms-api`): the DOI registration events below, sent with `posthog-node` from
`captureServerEvent` in `@curvenote/scms-server`. It never throws and gives up after a few seconds, so a
PostHog outage cannot fail or hold up a registration.

## DOI registration events

Property names are `snake_case`. Properties are ids and coarse codes only: never manuscript content, titles,
credentials or Crossref's raw messages. The user id is the distinct id, the same id the browser identifies by.

| Event | Fired when |
| --- | --- |
| `doi_registration_attempted` | A Register or Retry click created an attempt. |
| `doi_registration_succeeded` | Crossref confirmed the registration. A Crossref warning counts as success. This is not a check that the DOI resolves at doi.org. |
| `doi_registration_failed` | The registration moved to FAILED. Waiting for Crossref is never a failure. |
| `doi_registration_refused` | Register or Retry was refused before an attempt existed (not published, already has a DOI, in progress, site not set up, kind not eligible, blocking deposit issues). No attempt is recorded for it. |

Properties:

| Property | On | Value |
| --- | --- | --- |
| `registration_type` | all | `preprint` or `journal_article` |
| `account_method` | all | `curvenote_managed` or `organization_managed` |
| `environment`, `app`, `site_id` | all | from config / the site |
| `registration_id` | attempt, succeeded, failed | one per registration; groups every attempt |
| `deposit_id` | attempt, succeeded, failed | one per attempt; links an attempt to its outcome |
| `attempt_number` | attempt, succeeded, failed | 1 for the first attempt, higher for retries |
| `has_warning` | succeeded | `true` when Crossref accepted it with a warning |
| `failure_code` | failed | `crossref_rejected`, `site_credentials_rejected`, `no_deposit_after_horizon`, `no_result_after_horizon`, `site_not_active`, `internal_error`, `dispatch_failed`, `deposit_not_received` |
| `refusal_reason` | refused | `not_found`, `not_published`, `has_doi`, `not_active`, `in_progress`, `prefix_changed`, `kind_changed`, `journal_changed`, `kind_not_eligible`, `deposit_not_ready` |
| `blocking_issue_count` | refused | number of blocking deposit issues, when there were any |

How they are produced:

- **attempted** is sent from `startRegistration` right after the attempt is committed, before the Crossref job
  is dispatched, and attributed to the user who clicked. It is sent in the background so it does not slow the
  click.
- **succeeded / failed** are sent from `failDeposit` and `applyDepositResult` in
  `ee/sites/src/backend/registration/result.server.ts`, the only places a terminal state is written. They are
  sent after the database transaction commits and only when that call moved the registration out of SUBMITTING,
  so a redelivered job message sends nothing twice. They run in the Crossref job handlers, so they are sent even
  if the admin has left the page, and they are attributed to the user who first registered the submission.
- **refused** is sent from `startRegistration` for any refusal that created no attempt. An attempt that was
  created but could not be queued is not a refusal: it has `doi_registration_attempted` and then
  `doi_registration_failed` with `dispatch_failed`.
- A Crossref rejection is always `failure_code=crossref_rejected`. The text Crossref returned is stored on the
  attempt for the admin, and never sent.

## Verify

1. **Browser.** Put a token in the development secrets, set `environment: development`, run `bun run dev:scms`
   and open a page. A `$pageview` with `app=scms-app` and `environment=development` should appear in the
   project's Activity (live events) view. After signing in, events carry your user id.
2. **No token.** Remove the token: nothing is requested from PostHog and the app and registrations work.
3. **Attempt and outcome.** On a published submission, Register a DOI. `doi_registration_attempted` arrives
   straight away. `doi_registration_succeeded` or `doi_registration_failed` arrives when Crossref's result is
   processed, which can be minutes later and does not need the page open. Both carry the same `deposit_id`.
4. **Retry.** Retry a failed registration: a new `doi_registration_attempted` with a new `deposit_id`, the same
   `registration_id`, and a higher `attempt_number`.
5. **Pending.** While the registration shows "Waiting for Crossref" no outcome event is sent.
6. **Refusal.** Trigger a refusal, for example a submission whose deposit has blocking issues: one
   `doi_registration_refused` with the coarse `refusal_reason` and no attempt event.
7. **Analytics failure.** Point `apiHost` at an unreachable host: registrations still complete, and the server
   logs `[posthog] could not send`.

## Using the events in PostHog

These are setup steps in PostHog, not code. Filter every insight on `environment = production`, or use the
project's [test account filters](https://posthog.com/docs/data/test-accounts), so development and staging
traffic stay out.

- **Lifetime of a registration.** Build a [funnel](https://posthog.com/docs/product-analytics/funnels) with
  `doi_registration_attempted` as step 1. For step 2, combine `doi_registration_succeeded` and
  `doi_registration_failed` in one step, or save them as an
  [action](https://posthog.com/docs/product-analytics/actions) such as "DOI registration finished" and use that.
  Drop-off after step 1 is registrations still waiting or stuck. Make the conversion window longer than the 72
  hours the SCMS keeps polling Crossref for.
- **How long Crossref takes.** The funnel's time-to-convert view shows the time from attempt to outcome.
- **By type and account method.** Break the funnel down by `registration_type` and `account_method`.
- **Why registrations fail.** A [trends insight](https://posthog.com/docs/product-analytics/trends/overview) of
  `doi_registration_failed`, broken down by `failure_code`.
- **Where users are blocked.** The same for `doi_registration_refused`, broken down by `refusal_reason`.
- **Retries.** Break down or filter by `attempt_number`. A user who retries after a failure shows as attempted,
  failed, attempted, succeeded for one `registration_id`. To count registrations rather than attempts, count
  unique `registration_id`.
- **Watching a failure.** Open a person from a funnel drop-off or a failed event and watch their
  [session replay](https://posthog.com/docs/session-replay). Replays are browser events (`app=scms-app`) and the
  registration events are server events (`app=scms-api`); the shared user id links them.
- **Dashboards.** Pin these insights on a [dashboard](https://posthog.com/docs/product-analytics/dashboards).
