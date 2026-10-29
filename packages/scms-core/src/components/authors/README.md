# Authors & Affiliations Field

`AuthorField` is a shared React Router form component for structured author and affiliation capture.

## Route Action Contract

The host route action must handle these `intent` values:

- `search-orcid`: accepts `q`, returns `{ results: OrcidSearchHit[] }`.
- `search-orcid-by-id`: accepts `orcid`, returns `{ results: OrcidSearchHit[] }`.
- `fetch-orcid`: accepts `orcid`, returns `{ name, orcid, email?, affiliations? }`.
- `search-ror`: accepts `q`, returns `{ results: RorSearchHit[] }`.
- `save-fields`: accepts `payload` as JSON object of field updates and optional `objectId`, returns `{ objectId? }`.

The ORCID and ROR handlers are available from `@curvenote/scms-server`.
