# @curvenote/submission-sender

The sending side of a submission between two SCMS instances. It sends a submission to a peer, then turns the status messages the peer sends back into workflow transitions and timeline notes. When a message arrives after a gap in `seq`, or when `sync` is called, it asks the peer for the version's messages and applies the ones it missed, in order.

It has no server and no database: the store, the workflow engine and the network are passed in, so the sender can be tested against a receiver in memory. The `./memory` export holds an in-memory store for tests. It builds on `@curvenote/scms-peer`, which holds the contract both sides share.
