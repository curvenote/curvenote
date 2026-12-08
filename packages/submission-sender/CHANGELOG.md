# @curvenote/submission-sender

## 0.3.1

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A peer submission now names each file's slot and the work's fields, a status change reaches the workflow with its text and data, and the receiver hands every fetched file to the app that keeps it. A submit body must carry the work's title under `metadata.work`: one without it is refused with 400 before the receiver stores anything. The receiver hands its workflow the same note the sender's workflow gets for that status message: the notes, the reason, or the DOI and link. The receiver can run a status change or a finished fetch together with the message it queues, in a transaction the app provides, and can mark a fetch that stopped midway as failed. It tells the app where each file sits in the submit body. The receiver asks for another try when a file download times out, can't connect, or answers 5xx or 429, instead of failing the version, and a submit body whose file url isn't https (http only on localhost), or carries a username or password, is refused with 400.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A submission, status question or status message from an origin that isn't a partner, or with a signature that doesn't match, gets 401 `not-trusted`, as a ping does, so a stranger can't map an SCMS's partners.

- Updated dependencies:
  - @curvenote/scms-peer@0.3.0

## 0.3.0

### Minor Changes

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - A puts a submission back in PENDING when the author sends a new version, until B confirms receipt of it.

- Thanks [@stevejpurves](https://github.com/stevejpurves)! - New default workflows for the peer submission. `@curvenote/submission-sender`'s A goes PENDING, RECEIPT_CONFIRMED, NEW_VERSION_REQUESTED, PUBLISHED or REJECTED: received confirms receipt, changes_requested asks for a new version, posted publishes, and rejected or withdrawn rejects, while in_screening and accepted only add a note. Each of A's transitions runs from any state, so a receipt A missed and could not catch up on doesn't stop it publishing or asking for a new version. `@curvenote/submission-receiver`'s B adds PROCESSED between RECEIVED and IN_SCREENING: a job processes the files, and a screener starts screening, then accepts, asks for changes or rejects.

## 0.2.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A catches up on status messages it missed. `@curvenote/scms-peer` adds a status query and reply, `@curvenote/submission-receiver` answers it with every message of the version, and `@curvenote/submission-sender` asks for them when a message arrives after a gap in `seq`, or when `sync` is called, and applies the missed ones in order.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - New packages `@curvenote/scms-peer`, the status messages, submit body, workflow shape, trust checks on a signed request and retry schedule two SCMS instances share when one sends a submission to the other, with an in-memory network for tests, `@curvenote/submission-receiver`, the receiving side that checks a peer's submit, keeps each version once, fetches its files and sends status messages through an outbox that retries, and `@curvenote/submission-sender`, the sending side that sends a submission to a peer and turns its status messages into workflow transitions and timeline notes.

### Patch Changes

- Updated dependencies:
  - @curvenote/scms-peer@0.2.0
