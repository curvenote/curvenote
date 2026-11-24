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

## Reading

- **`GET /v1/relations?doi=…`** (`platform/scms/app/routes/api/v1.relations/`): what relates to a
  DOI, across all sites. The DOI can be an identifier end (a preprint we don't host) or a hosted work's DOI
  (a review, asked about by its own DOI: the review is returned as `work`). Each item is a related work, as
  the site works listing formats it (`sites.works.formatSiteWorkDTO`), or an identifier, with how it relates
  to the DOI. Optional `type` filters by term; `limit` and `page` paginate, in memory.
- **The work's timeline** in the SCMS shows its relations, read from its end
  (`works.dbGetWorkRelations`, `app/routes/app/works.$workId/relations.server.ts`).
- Edges are created and read only; nothing edits or removes one through the app or the API yet.

## Who sees what

An edge has no visibility of its own. It shows when the works at its ends can be seen; an identifier end is
public.

- **`/v1/relations`** shows a work only if it is published on a site that is public and not external. That
  answer is the same for everyone, so it is cached at the edge (`SEMI_STATIC_BURST_PROTECTION`).
- **The timeline** uses `works.dbWorksVisibleToUser`: a work is visible to someone with `work:read` on it, or
  to anyone once it is published as above. A work seen only because it is published links to its DOI, not
  its app page, which would refuse that viewer.
- A withdrawn (unpublished) version doesn't remove the edge; the edge still names that version.

## Tests

- Unit tests sit beside the code: `relations.server.test.ts`, `visibility.server.test.ts` and
  `register-works.server.test.ts` in `scms-server`, and the route's `relations.server.test.ts`.
- `tests/integration/relations/register-works-relations.spec.ts` runs `register-works` and `/v1/relations`
  against the test database, including the database's constraints on edges.
- Persona sweep cases are in `tests/e2e/suites/api.anon.yml` and `api.auth.yml`.
