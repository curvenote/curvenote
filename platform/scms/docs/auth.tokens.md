---
title: API tokens and signing secrets
description: What an API token depends on, what invalidates it, and which secret signs which token
---

This page covers the API tokens people create in Settings › Tokens, the service-account tokens a site makes, and the session tokens the CLI swaps them for. It lists the config and data each token depends on, so you know what a change will break before you make it. The last section lists the other signing secrets in the SCMS and what each one signs.

## How an API token works

An API token is an HS256 JWT signed with `api.jwtSigningSecret`. `createUserToken` in `packages/scms-server/src/backend/sign.tokens.server.ts` makes it with these claims:

`sub`
: `<userId>/<tokenId>`. The token ID is the ID of a `UserToken` row.

`iss`
: `api.userTokenIssuer`, a URL ending in `/tokens/user`.

`aud`
: `api.userTokenAudience`, the login URL the CLI posts the token to.

`cfg`
: `api.tokenConfigUrl`, where the CLI reads its API config.

`exp`
: The expiry chosen in the form. A token made with "No expiration" has no `exp`.

Two kinds of token are made this way:

- User API tokens, made in Settings › Tokens (`app/routes/app/settings.tokens`).
- Site service-account tokens, made on a site's Users page (`ee/sites/src/routes/$siteName.users`). They are user API tokens for the site's service user.

The CLI doesn't call the API with the API token itself. It posts the token to the `aud` URL. The server runs `login()` (`packages/scms-server/src/backend/loaders/tokens/session.server.ts`), which checks the token and returns a session token. A session token is a JWT signed with the same secret. It lasts 15 minutes, and its `iss` ends in `/tokens/session`. The ETL routes accept either kind of token directly.

## What an API token depends on

`validateUserJWT` (`packages/scms-server/src/backend/loaders/tokens/user.server.ts`) accepts a token only when all of these hold:

1. **The signature checks out against `api.jwtSigningSecret`.** If the secret changes, every API token stops working, service-account tokens included. Any session tokens already issued stop working too. Nothing accepts an old key and a new key side by side.
2. **The issuer is accepted.** `iss` must end in `/tokens/user` and be in `[userTokenIssuer, ...acceptedUserTokenIssuers]`. If `userTokenIssuer` changes, for example when the domain moves, every existing token fails until the old issuer URL is added to `acceptedUserTokenIssuers`. That list exists for exactly this.
3. **The token hasn't expired.** `jwt.verify` checks `exp`. The CLI checks it too, and warns before a token expires.
4. **Its `UserToken` row still exists.** The server looks the row up on every use, so deleting the row revokes the token at once.

The CLI also needs the URLs inside the token to keep working. It posts to `aud` and reads config from `cfg`. The server never checks `aud`. But if the login or config URL a token was made with stops answering, the token is dead in practice, even though the server would still accept it.

## What invalidates tokens

| Change                                                                                   | Effect                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.jwtSigningSecret` changes                                                           | Every API token, service-account token and session token fails. The editor API verifies session tokens with this secret too (see below).                                                                                                                                                          |
| `api.userTokenIssuer` changes without the old URL in `acceptedUserTokenIssuers`          | Every API token made before the change fails.                                                                                                                                                                                                                                                     |
| `userTokenAudience` or `tokenConfigUrl` stops answering, for example after a domain move | The CLI can't use tokens made with the old URLs.                                                                                                                                                                                                                                                  |
| A user revokes a token in Settings › Tokens                                              | That token fails at once.                                                                                                                                                                                                                                                                         |
| A site's service account is deleted, or its tokens are removed                           | That service user's tokens fail at once.                                                                                                                                                                                                                                                          |
| The database is reset or restored from an older copy                                     | Tokens with no row in the restored data fail.                                                                                                                                                                                                                                                     |
| The token's `exp` passes                                                                 | That token fails.                                                                                                                                                                                                                                                                                 |
| A user is disabled or set to pending, or is waiting for approval                         | `login()` refuses their tokens with 401, API routes refuse a session token they already hold, and a job credential minted for one of their jobs — a legacy handshake or a scoped job token — is refused with 401 on every route. Re-enabling the account restores the ones that have not expired. |

These changes don't invalidate API tokens:

- Changing `sessionTokenIssuer` or `sessionTokenAudience`. They affect only new session tokens.
- Changing any other secret in the last section.

## Revocation and expiry

Revocation works through the `UserToken` row: delete the row and the token is refused on its next use. Expiry works through the signed `exp` claim, which nobody can change without breaking the signature.

The `date_expires` column holds the same date as `exp`, for the tokens page to show. Nothing reads it when a token is checked, so editing it in the database neither shortens nor lengthens a token. To cut a token short, delete its row.

Things to know:

- **A revoked token can still be used for up to 15 minutes.** Session tokens are checked by signature only, not against the database. A client that already has a session token keeps working until it expires.
- **"No expiration" tokens last until someone revokes them.** Nothing expires them on its own.
- **There's no "revoke everything" switch.** Rotating `jwtSigningSecret` revokes every token, but it also breaks service accounts, session tokens already issued and the editor API. To revoke one user's tokens, delete their `UserToken` rows, or disable the account.

## Which secret signs what

`api.jwtSigningSecret` signs only API tokens and session tokens:

- User API tokens and service-account tokens.
- Session tokens, both the ones the CLI gets from `login()` and the ones the SCMS makes to call the old editor API (`app/routes/app/editor/db.server.ts`).

The editor API isn't in this repository, but it verifies those session tokens, so it holds the same secret. Rotating `jwtSigningSecret` has to happen in the SCMS and the editor API together.

The other signing secrets:

| Config key                                                 | What it signs                                                                                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.previewSigningSecret`                                 | Preview tokens: submission and magic-link previews, work previews, build and job pages, compliance reports, extension timeline items      |
| `api.handshakeSigningSecret`                               | Handshake tokens between services: job dispatch and queue messages, checks, the converter, cron, and extensions' webhooks and ingests     |
| `api.authCookieSecret`                                     | The SCMS sign-in session cookie, and the cookies each sign-in provider sets (Google, GitHub, ORCID, Okta, Bluesky, Firebase)                   |
| `api.sessionSecret`                                        | The theme's session cookie (`packages/scms-server/src/theme.server.ts`)                                                                        |
| `api.propertyPublicKey` with `api.privateSiteClaimSubject` | Verifies the private-site tokens themes send (`packages/scms-server/src/backend/sign.private.server.ts`)                                       |
| `api.privateCDNSigningInfo`                                | Signed URLs for the private CDN                                                                                                                |
| `api.resend.apiKey`                                        | Email unsubscribe links                                                                                                                        |

Unsubscribe links are HS256 JWTs signed with the Resend API key (`createUnsubscribeToken` in `sign.tokens.server.ts`), and last 60 days by default. Rotating the Resend key breaks every unsubscribe link already sent.
