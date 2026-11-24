---
title: Email sign-in
description: Signing in with a code sent by email, which account an address reaches, and how to turn it on
---

The `email` auth provider signs people in with a six-digit code sent to their address. The same email has a link that signs in on the device that opens it. There are no passwords.

## Turning it on

```yaml
auth:
  email:
    displayName: Email
    allowLogin: true # show it on /login
    provisionNewUser: false # true: an address no account holds can sign up
    allowLinking: true # Settings › Linked accounts › Email
    adminLogin: false # true: system admins may use it, and it shows on /login/admin
    ssoOnly: [okta] # accounts linked to these providers never sign in by email
    blockedDomains: [] # e.g. [example.org]
```

It needs no secret of its own: links are sealed with a key derived from `api.authCookieSecret`. Rotating that secret signs everyone out and voids open links and codes.

With `allowLogin: false` and `adminLogin: true`, only system admins can use it, from `/login/admin`. Codes then go only to addresses that sign in an admin: anyone else who asks gets no email.

In development every email goes to Mailpit, which `bun run dx:up` starts: read it at http://localhost:8025. The code and link are also printed in the server log, as `[email sign-in] code 123456, or http://…`. Email sign-in is on in the development config, including sign-up and `/login/admin`.

## Which account an address signs in to

SCMS finds users by linked account, and `User.email` is whatever someone typed at signup. So after the code or link proves an address, it signs in only through:

1. **an `email` linked account** for that address; or
2. **a `google` or `okta` linked account** whose address the provider verified. This works only when exactly one user has one. The first time, an `email` linked account is added, so email sign-in is on from then on.

If the address is only someone's `User.email`, they're told to sign in the usual way and turn email sign-in on in Settings › Linked accounts, where they confirm the address with a code. An address no account holds gets a new pending user, but only with `provisionNewUser`.

These accounts never sign in by email:

- disabled users;
- `SERVICE` and `SYSTEM_SERVICE` accounts;
- system admins, unless `adminLogin` is on;
- accounts linked to a provider in `ssoOnly`;
- addresses in `blockedDomains`.

These rules live in `decideSignIn` (`packages/scms-server/src/modules/auth/email/accounts.server.ts`), with a test for each case.

## The flow

- `POST /auth/email` with `intent=request` looks the address up and, if it may sign in, sends the email. It does this after the response, through `waitUntil`, so the page says the same thing at the same speed for every address. It sends one email a minute per address, and ten a day.
- `POST /auth/email` with `intent=code` checks the code. A code works for 15 minutes. Each address gets five wrong tries an hour, counted atomically and across new codes.
- Across addresses (`throttle.server.ts`, the `EmailSignInThrottle` table), with hourly limits set in `auth.email.limits`: one IP can have 100 codes sent (`sendsPerIp`) and enter 50 wrong codes (`wrongCodesPerIp`), and 1000 codes go out in all (`sends`). Only wrong codes count against an IP, so people sharing one, at a university or an institute, don't use it up by signing in. An IPv6 address counts as its /64. A request over a limit is refused the way any other is (no email, or a code that didn't work) and logged with the hashed key. IPs are stored only as hashes, and the per-IP limits don't apply when a request has no IP (local development).
- `GET /auth/email/callback?token=…` only shows a "Sign in" button, because mail scanners open every link in an email. The `POST` uses up the link and signs in.

Only hashes of codes and link nonces are stored, in the `EmailSignIn` table, keyed by address. A code's hash is an HMAC with a key derived from `api.authCookieSecret`, since a six-digit code has only a million values and a plain hash of one could be reversed from a leaked row. The link is AES-256-GCM sealed, so the address never appears in a URL.

## Verified email addresses

A user's address is verified once they enter a code sent to it. Their `email` linked account is the record: it's pending from when the code is sent until it's entered, and not pending after. The verified account becomes their primary email (`User.primary_email`), and `User.email` is set to its address. Signing in or up by email, and turning on email sign-in in Settings, verify the address the same way.

```yaml
app:
  emailVerification:
    enabled: true # confirming addresses: My Account's Add email and Confirm
  signup:
    steps:
      - type: 'verify-email'
        title: 'Confirm your email'
```

- **Off by default:** without `enabled`, My Account lists the user's addresses with no Add email, no Confirm and no Confirmed or Not confirmed tags, and its action refuses to add, confirm or prove one. Making an address primary and removing one still work. The `verify-email` signup step is set on its own.
- **Signup:** with a `verify-email` step, signup can't finish until the address is verified. It's already done for someone who signed up by email.
- **Existing users aren't asked.** A signed-in user with no verified address confirms one in My Account when they choose to. A feature that needs a verified address asks for one when the user first tries it; none does yet.
- **My Account:** with `enabled`, Settings › My Account lists every address with Confirmed or Not confirmed (the UI says "confirm" for verify). **Add email** adds one and sends it a code; **Confirm** sends a new code; the row menu makes a confirmed address primary or removes any address but the primary. Its intents are `email-add`, `verify-email-send`, `verify-email-confirm`, `email-make-primary` and `email-remove`, on that page's action.

## Several addresses

Each address is its own `email` linked account: `UserLinkedAccount` allows one account per provider for every provider but email, and each email address once per user (two partial unique indexes). `User.primary_email` names the primary one:

- **Any confirmed address signs in by email,** to its own account. An address that isn't confirmed yet doesn't.
- **Adding an address needs a fresh proof** when the account already has a confirmed one: a code sent to it (the primary, if confirmed), entered in the last ten minutes, or an email sign-in that recent. The session records it as `emailProvedAt`, and `proof.server.ts` checks it. So a stolen session can't add its own address and keep a way in. My Account asks for it as soon as Add email is pressed, before the new address: "Confirm it's you" says what's about to happen, and Continue sends the code. It asks again if the proof goes stale before the address is sent; Linked Accounts' email card refuses without it. A user with no confirmed address has nothing to prove with, so a recent sign-in is the proof instead.
- **A first address needs a recent sign-in.** While an account has no confirmed address, a code goes to an address only from a session that signed in within the last 30 minutes (`signInTooOldForFirstAddress`). Every sign-in records its time in the session (`signedInAt`, set by `withSessionVersion`); a session from before then counts as old. This covers every place a first address is confirmed: the signup checklist, My Account and Linked Accounts' email card. An older session is told to sign in again, with a **Sign in again** button that signs it out. Without this, someone holding an old session could confirm an address of their own and keep a way in. The window is longer than the proof's ten minutes, so a new user can work through the signup checklist without signing in twice.
- Confirming an address makes it primary only when the user has none yet. **Make primary** changes which one gets account email, and `User.email` follows the primary address until it goes away.
- A user who has only `User.email` sees it as their primary, not confirmed. It becomes a pending `email` linked account when they add another address.
- Settings › Linked accounts lists each confirmed address, and doesn't unlink them: My Account adds and removes addresses.
- Confirming an address, or removing a confirmed one, changes how the account signs in, so it signs out the user's other sessions, as turning on email sign-in in Settings does.

## Sessions

Every session carries the user's `session_version`, and a session whose number doesn't match is refused. Turning email sign-in on or off in Settings bumps it, which signs out the account's other sessions and keeps the current one. `dbBumpSessionVersion(userId)` does the same for anything else that should end every session.

Every sign-in also accepts `returnTo` only when it's a path on this site (`safeReturnTo`).

## For extensions

`requestEmailCode(ctx, address)` and `verifyEmailCode(address, code)` send a code with no link and check it, for someone who is already signed in. An email sign-in records `emailProvedAt` in the session.
