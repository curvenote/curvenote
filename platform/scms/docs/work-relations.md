# Work relations

A work relation is a directed edge between two works, or between a work and a work we don't host: a review
`isReviewOf` a preprint. An ingest client uses them so a preprint's reviews and the authors'
response can be found from the preprint's DOI.

## The model

- **One table, `WorkRelation`** (`prisma/schema/work.prisma`), and it is the source of truth.
  Relations aren't copied into work metadata.
- **Forward terms only.** The vocabulary is Crossref's, in `@curvenote/common` (`workRelations.ts`):
  `isReviewOf`, `isReplyTo`, `references`, `isPreprintOf`, … An inverse (`hasReview`) is accepted wherever a
  term is, and stored as its forward term with the ends swapped.
- **Each end is a hosted work or an identifier, never both.** A hosted end records the version it was made
  at (`from_work_version_id`, `to_work_version_id`), so a review of v1 keeps pointing at v1. An identifier
  end is a DOI (or a URI, PMID, …), normalized by `normalizeWorkRelationIdentifier`. At least one end is
  hosted. The migration's CHECK constraints and partial unique indexes enforce this, and that an edge is
  stored once.
- **An end keeps what it was made with.** A DOI end stays a DOI even after a work with that DOI is hosted;
  nothing rewrites it into a work end. Reads by DOI find both kinds (below).
- **bioRxiv and medRxiv versions are dropped.** Their DOIs are written with a version (`…875419v2`), and an
  edge names the preprint as a whole, so `normalizeWorkRelationIdentifier` drops `vN` from DOIs with those
  prefixes, on write and on read.
- **Review attributes live on the review**, not the edge: round and referee number in WorkVersion
  `metadata.review`, the source in SubmissionVersion `metadata.<source>`.

## Writing: `POST /v1/etl/register-works`

The only way edges are made today (`packages/scms-server/src/backend/etl/register-works.server.ts`).

- One call registers a set of works on one site, by `Work.key` (works may have no DOI), and the edges
  between them and to identifiers, in one transaction. Each end of an edge in the body is a `ref` to a work
  in the same call or an identifier, and at least one is a `ref`.
- It publishes what it registers, through `registerWorkInTx`, which `register-work` shares.
- A work gets a new version only when its `content_hash` changes, and an edge already there is left as it
  is, so repeating a call changes nothing. `dry_run` reports what would be created without writing.
- Auth: a bearer user token, whose user is an admin of the site named in the body (or a system admin), the
  same check as `register-work` (`etl/auth.server.ts`). External sites are refused.
- Two calls creating the same new key or edge at once: the second fails with its transaction.
- Every call, a dry run included, queues the DOIs at the ends of its edges for the
  [link metadata](link-metadata.md) cache, so the next harvest fills it for edges already ingested.

## Reading

- **`GET /v1/relations?doi=…`** (`platform/scms/app/routes/api/v1.relations/`): what relates to a
  DOI, across all sites. The DOI can be an identifier end (a preprint we don't host) or a hosted work's DOI
  (a review, asked about by its own DOI: the review is returned as `work`). Each item is a related work, as
  the site works listing formats it (`sites.works.formatSiteWorkDTO`), or an identifier, with how it relates
  to the DOI. Optional `type` filters by term; `limit` and `page` paginate, in memory. An identifier item,
  and the response itself when the DOI isn't hosted, has `external`: what doi.org says about it, shaped like
  a work ([link metadata](link-metadata.md)). The response's own `external` is read only when the DOI is on
  an edge whose other end the response may show (before the `type` filter); otherwise it is null.
- **`GET /v1/relations/subjects?relation=…`** (`platform/scms/app/routes/api/v1.relations.subjects/`):
  the distinct things that have a relation, across all sites. A review site lists every preprint with a
  review on it with `?relation=hasReview&object_site=<site>`.
  - **A term reads as a sentence: _subject term object_.** The endpoint lists the subjects. With `hasReview`
    the subject is the article and the object the review; with `isReviewOf` it is the other way round. An
    inverse term is accepted as anywhere else, so the term decides which stored end is listed, and there is
    no direction parameter. "From" and "to" name the stored ends of an edge, which an inverse term swaps, so
    the API doesn't use them.
  - **A subject is a work or an identifier**, whichever the edges hold: `work` (as the site works listing
    formats it, for `subject_site` when given, otherwise its latest public site) or `identifier`
    (`{ type, value }`). A DOI end and a hosted work with that DOI are two subjects, as an end keeps what it
    was made with.
  - Each item has `count` (distinct matching objects, not edges), `latest` and `links.relations` (its
    `/v1/relations?doi=…`, when it has a DOI). `total` counts subjects. An identifier subject also has
    `external`, its title, authors and date from doi.org, or null ([link metadata](link-metadata.md)). `latest` is the newest publication
    date at either end of the subject's edges, counting hosted ends that pass the site filters: a preprint
    with three reviews has its newest review's date, and a review of a preprint we don't host has its own.
    Every edge has a hosted end, so it is set whenever those publications have dates.
  - `object_site` and `subject_site` keep only objects, or subjects, that are works published on that site.
    `sort` is `latest_desc` (default) or `latest_asc`; ties go by subject. `page` (from 0) and `limit` (1 to
    500, default 10) paginate in the database (`works.dbListRelationSubjects`): one `GROUP BY` over the
    edges, joined to each hosted end's public publications, with the total as a window count. With a site
    filter, Postgres starts from that site's submissions, so a site's page costs what its own edges cost.
- **The work's timeline** in the SCMS shows its relations, read from its end
  (`works.dbGetWorkRelations`, `app/routes/app/works.$workId/relations.server.ts`).
- Edges are created and read only; nothing edits or removes one through the app or the API yet.

## Who sees what

An edge has no visibility of its own. It shows when the works at its ends can be seen; an identifier end is
public.

- **`/v1/relations`** and **`/v1/relations/subjects`** show or count a work only if it is published on a site
  that is public and not external, at either end of an edge (`works.dbLatestPublicRowsForWorks` in
  `scms-server`). That answer is the same for everyone, so it is cached at the edge
  (`SEMI_STATIC_BURST_PROTECTION`).
- **The timeline** uses `works.dbWorksVisibleToUser`: a work is visible to someone with `work:read` on it, or
  to anyone once it is published as above. A work seen only because it is published links to its DOI, not
  its app page, which would refuse that viewer.
- A withdrawn (unpublished) version doesn't remove the edge; the edge still names that version.

## Tests

- Unit tests sit beside the code: `relations.server.test.ts`, `visibility.server.test.ts` and
  `register-works.server.test.ts` in `scms-server`, and the routes' `relations.server.test.ts` and
  `subjects.server.test.ts`.
- `tests/integration/relations/register-works-relations.spec.ts` runs `register-works`, `/v1/relations` and
  `/v1/relations/subjects` against the test database, including the database's constraints on edges.
- Persona sweep cases are in `tests/e2e/suites/api.anon.yml` and `api.auth.yml`.
