# @curvenote/scms-peer

The contract two SCMS instances share when one sends a submission to the other. The sender submits a manuscript and its files; the receiver answers with status messages as the submission moves through its workflow.

The package holds the status message envelope and its parser, the submit body and its parser, the status query a sender uses to ask for the messages it missed and its reply, the workflow shape both sides read, and the paths and integration names of the routes between them. It signs a request and checks one in a fixed order: a readable token, an ACTIVE peer row, then the signature, audience, expiry and body hash, and last a token id never seen before. Reading and verifying a token sit behind a `Verifier`, so tests can use a fake one. It also holds the retry schedule for a message that could not be sent: waits of 1, 5, 30 and 120 seconds, then the message fails.

It has no server and no database, so both sides can be built on it and tested against each other. The `./memory` export holds the stand-ins for tests: an in-memory network that can hold, drop, tamper with or forge a request, a peer store, fake keys and a fake verifier.

An SCMS backs `PeerStore` with its database. A service with no database uses `createAllowlistPeerStore`, and trusts the origins in its config. For example:

- A bad entry throws when the store is created and names the entry: `https://workspace.example/api is not a peer origin: it has a path`.
- Duplicates and case are normalized: `https://Workspace.example/` matches `https://workspace.example`.
- An entry trusts one direction only: that origin as a sender (`submission-sender`).
- The service supplies `claimJti`, backed by storage that survives a restart, so a token is accepted once.
