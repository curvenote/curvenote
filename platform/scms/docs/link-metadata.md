# Link metadata

A cache of what a registry says about DOIs we don't host: their titles, authors and dates. Relations
name preprints we don't host only by DOI (see [work relations](work-relations.md)), and a page can't show a
list of bare DOIs.

## The table

`LinkMetadata` (`prisma/schema/link-metadata.prisma`) is an ordinary table used as a key-value
store. Nothing points at a row, and any row can be deleted and fetched again.

- **`key`** is the normalized identifier: `doi:` and the DOI as `normalizeWorkRelationIdentifier` writes it,
  so it matches the edges' `to_identifier`, and a bioRxiv `v2` or a doi.org URL lands on the same row. Later,
  `url:` keys for other links. A key is at most 500 characters (`LINK_METADATA_KEY_MAX`), as normalizing
  keeps a DOI to 496 and refuses one with a `.` or `..` path segment (`hasDotSegment` in
  `@curvenote/common`, read as a URL parser reads it, `%2e` and `\` included), which `https://doi.org/<doi>`
  would collapse to a different DOI.
- **One source per kind of key**, so one row per key: a `doi:` key is fetched from doi.org. `source` records
  what produced the row.
- **`data` is the source's raw response** when found, at most 1MB: a bigger response is `missing`
  with reason `too-large`. Fields are picked out of it when an API response is built
  (`links.externalWorkOf`), so a better mapping needs no refetch, and are cut there: titles, container
  titles, publishers and types at 1024 characters, author names at 256, author lists at 200. On a `missing` or `failed` row it
  says why instead: `reason` (`http` with its `status` and the `host` that answered, `timeout`,
  `network` with its `code` and `message`, `invalid-json`, `not-a-record`, `too-large`, `redirect` with
  the refused `host`, or `too-many-redirects`),
  a 429's or 5xx's `retry_after`, and `elapsed_ms`, how long the request took. Redirects are followed,
  so `host` says whether doi.org or the registry it sent us to (Crossref, DataCite) refused.
  A failed or refused refetch of a `found` row keeps the found data, so its reason is only in the log
  line `[links] doi.org fetch failed`.
- **`status`** is `found`, `missing` or `failed` (a timeout, 429 or 5xx). `missing` is doi.org having
  no record, or a refusal, which comes back the same next time: a record over 1MB, or a redirect we
  don't follow.
- **`expires_at`** is when a row may be fetched again; null never expires.

## Fetching from doi.org

`GET https://doi.org/<doi>` with `Accept: application/vnd.citationstyles.csl+json`. For a Crossref DOI
(bioRxiv, medRxiv, most journals) doi.org answers with Crossref's record; it answers DataCite DOIs (arXiv,
Zenodo) in the same format. Requests carry `User-Agent: Curvenote-SCMS (mailto:support@curvenote.com)`,
as Crossref asks of automated clients; `api.linkMetadata.contactEmail` changes the address.

doi.org answers a CSL-JSON ask with a redirect to the registry, so redirects are followed by hand and
checked: a redirect may only point to https on doi.org or a registration agency's host
(`*.crossref.org`, `*.datacite.org`, `*.crosscite.org`, `*.medra.org`, `*.japanlinkcenter.org`), on
the default port and with no credentials in the URL, at most four hops. doi.org sends a CSL-JSON ask on
in one hop (Crossref to `api.crossref.org`, DataCite to `data.crosscite.org`). A DOI with no CSL-JSON
is redirected to its landing page instead, which whoever registered the DOI chose, so a redirect
anywhere else, such as an internal address or an arbitrary third party, is refused as `missing` with
reason `redirect` and its host recorded: the SCMS never issues a request to it. A chain still
redirecting after four hops is `missing` with reason `too-many-redirects`. A DOI from an agency that
isn't on the list is `missing`/`redirect` too, and its log line names the host to add.

- **A shared limit of 5 requests a second** (`api.linkMetadata.requestsPerSecond`), across every SCMS
  instance. That's half of Crossref's polite-pool limit for single-record lookups, which doi.org passes
  Crossref DOIs on to. Each request takes a place in the current one-second window, counted in
  `RateLimitCounter` (the store the jobs API's rate limit uses); a full window waits for the next. An API
  response waits no longer than its 1.5-second budget, and a job up to about 3.5 minutes. A key still
  waiting then is put off, not failed: nothing is written, and it is queued again (a job's results count
  it as `deferred`). When the counter can't be reached, the request goes ahead.
- At most 3 requests at once per instance (Crossref's concurrency limit), 5 seconds each. Two callers
  asking for one key share a request.
- A failed refetch of a `found` row keeps its data and only moves its expiry.

## How long a row lasts

`api.linkMetadata.ttlMinutes`, per status, where null never expires. Defaults: `found` never, `missing` a
day (a DOI can be registered after we first see it), `failed` ten minutes.

An expired row is fetched again the next time something asks for it: an ingest or an API response. There
is no schedule, as only keys something has asked for are ever in the table.

## How rows get there

- **At ingest.** Every `POST /v1/etl/register-works` call, a dry run included, queues the DOIs at the ends
  of its edges (`links.queueLinkMetadata`). Keys with a current row, or already in an unfinished job, are
  skipped. The rest go into `FETCH_LINK_METADATA` jobs of at most 50 keys on the job queue, which run in the
  SCMS. A harvest that sends its whole manifest each run fills the cache for
  edges ingested before it existed. A dry run still writes no works or edges.
- **On a request.** `/v1/relations` and `/v1/relations/subjects` read the cache for their identifiers
  (`links.externalWorksFor`). A key with no current row is fetched within 1.5 seconds, and queued if it
  isn't back in time. The responses are edge-cached, so this is rare.

`FETCH_LINK_METADATA` can't be created over `POST /v1/jobs`, so no caller can make the SCMS fetch arbitrary
DOIs.

## In API responses

An identifier item has `external`, shaped like a hosted `work` with the same field names, so one
component can show both:

```ts
type ExternalWorkDTO = {
  title: string;
  authors: { name: string; orcid?: string }[];
  date_published?: string; // as precise as the registry gives it: 2026, 2026-01, 2026-01-05
  doi?: string;
  container?: string; // the journal or preprint server: "bioRxiv"
  publisher?: string;
  type?: string; // posted-content, journal-article, dataset, …
};
```

`external` is always there on an identifier item. It is null when doi.org has no record of the DOI, when
the fetch failed (it is tried again), or when the identifier isn't a DOI. `/v1/relations` also sets
`external` for the DOI asked about when we don't host it, but reads it only when the DOI is on an edge
whose other end the response may show: for any other DOI it is null, and no row is made and nothing is
fetched, so an anonymous caller can't fill the cache with DOIs of their choosing.

## Code and tests

- `packages/scms-server/src/backend/loaders/links/` (`links` in `@curvenote/scms-server`): keys,
  config, the doi.org fetch, the CSL-JSON mapping and the queue. The job handler is
  `jobs/handlers/fetch-link-metadata.server.ts`.
- Unit tests: `loaders/links/links.test.ts` and `etl/register-works.server.test.ts`.
- `tests/integration/links/link-metadata.spec.ts` runs the cache, its expiry and its jobs against the test
  database and pgmq; `tests/integration/relations/register-works-relations.spec.ts` checks an ingest queues
  its DOIs and the endpoints return `external`. Neither calls doi.org.
