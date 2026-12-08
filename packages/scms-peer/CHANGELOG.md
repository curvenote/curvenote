# @curvenote/scms-peer

## 0.3.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A peer submission now names each file's slot and the work's fields, a status change reaches the workflow with its text and data, and the receiver hands every fetched file to the app that keeps it. A submit body must carry the work's title under `metadata.work`: one without it is refused with 400 before the receiver stores anything. The receiver hands its workflow the same note the sender's workflow gets for that status message: the notes, the reason, or the DOI and link. The receiver can run a status change or a finished fetch together with the message it queues, in a transaction the app provides, and can mark a fetch that stopped midway as failed. It tells the app where each file sits in the submit body. The receiver asks for another try when a file download times out, can't connect, or answers 5xx or 429, instead of failing the version, and a submit body whose file url isn't https (http only on localhost), or carries a username or password, is refused with 400.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A peer row is `INACTIVE` or `ACTIVE`; Pending and Paused were refused the same way, so they became one status.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A service with no database can answer "do I know you?" from the origins in its config: `createAllowlistPeerStore` in `scms-peer` builds a `PeerStore` from a list of partner origins and the `claimJti` the service supplies, and lists its partners as `rows` so the service can ping each one. The check that an entry is a bare peer origin (`parsePeerOrigin`) moved from `scms-server` into `scms-peer` for it, and SCMS reads it from there.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A ping that fails before its signature checks out gets one answer, 401 `not-trusted`, whether its origin isn't a partner or its signature doesn't match, so a stranger can't map an SCMS's partners. A partner's row is checked for Active only after its signature verifies. Test connection says "`<host>` doesn't trust this SCMS yet (not added, or the keys don't match)". `refusalForCaller` in `scms-peer` gives the answer a caller sees for any refusal.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - Test connection's client and handler (`pingPeer`, `answerPing`) live in `scms-peer`, so code outside the server can run the same ping. `scms-peer`'s test verifier keeps a key page 10 minutes and fetches it again for a key id it doesn't know, as SCMS's verifier does, and both times are constants SCMS reads. `scms-peer/memory` exports `forgeToken` for tests.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - The peer ports take what real keys and a database need: the verifier gets the matched peer row, `claimJti` gets the issuer and an expiry, claims carry the method and URL, and the contract names the ping path and the standard JWKS path.

### Patch Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A deployed SCMS, or a service, takes only a domain name as a partner's origin. Besides `localhost` and `127.0.0.1`, `parsePeerOrigin` now refuses `*.localhost` names, `localhost.` and any IP address (`127.0.0.2`, `10.0.0.5`, `169.254.169.254`, `[::1]`), so Test connection can't be pointed at the server's own machine or network. An SCMS on localhost still accepts them.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A peer request with a query string is refused as `wrong-request`. A signed note covers the method, path and body but not the query, so a query added on the way could otherwise change what a route does.

## 0.2.0

### Minor Changes

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - A catches up on status messages it missed. `@curvenote/scms-peer` adds a status query and reply, `@curvenote/submission-receiver` answers it with every message of the version, and `@curvenote/submission-sender` asks for them when a message arrives after a gap in `seq`, or when `sync` is called, and applies the missed ones in order.

- Thanks [@agutierrezgit](https://github.com/agutierrezgit)! - New packages `@curvenote/scms-peer`, the status messages, submit body, workflow shape, trust checks on a signed request and retry schedule two SCMS instances share when one sends a submission to the other, with an in-memory network for tests, `@curvenote/submission-receiver`, the receiving side that checks a peer's submit, keeps each version once, fetches its files and sends status messages through an outbox that retries, and `@curvenote/submission-sender`, the sending side that sends a submission to a peer and turns its status messages into workflow transitions and timeline notes.
