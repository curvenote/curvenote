# @curvenote/submission-receiver

The receiving side of a submission between two SCMS instances. It checks a peer's submit, answers before it has the files, keeps each version of a submission once, then fetches the files and reports whether that worked. It walks the submission through its workflow and sends a status message back to the peer for each step through an outbox, which retries a message that could not be sent on the schedule in `@curvenote/scms-peer`. A message that runs out of retries fails without holding up the next one, and the peer can ask for every message of a version to catch up on what it missed.

It has no server and no database: the store, the workflow engine and the network are passed in, so the receiver can be tested against a sender in memory. The `./memory` export holds an in-memory store for tests. It builds on `@curvenote/scms-peer`, which holds the contract both sides share.
