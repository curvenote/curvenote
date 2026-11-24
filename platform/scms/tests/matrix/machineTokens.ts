/**
 * The value of each machine placeholder: real tokens from the SCMS's own minters and the
 * ids of the seeded jobs. No database and no config file: the caller passes the jobs it seeded and
 * the keys to sign with (tests/e2e/machinePrincipals.ts passes the SCMS test config's; the unit
 * tests pass the shared test keys).
 */
import type { AuthorizationDetail, TokenProfile } from '@curvenote/scms-core';
import { cronEndpointScope } from '@curvenote/scms-core';
import {
  createHandshakeToken,
  createScopedHandshakeToken,
  exchangeNonceHash,
  mintCronToken,
  mintJobToken,
  mintQueueStamp,
  type MachineTokenKeys,
} from '@curvenote/scms-server';
import { identity, testExchangeNonce } from '@curvenote/scms-server/testing';
import { parseMachinePlaceholders } from './placeholders';
import type { MachinePlaceholder, TokenVariant } from './placeholders';

/** The jobs seeded for one job type, and what they are linked to. */
export type MachineFixture = {
  jobType: string;
  /** RUNNING, the job each token is for unless a variant says otherwise. */
  jobId: string;
  /** A second RUNNING job of the same type. */
  otherJobId: string;
  /** A COMPLETED job of the same type. */
  finishedJobId: string;
  /** A RUNNING job of the same type whose token_version is 2: its version 1 tokens are revoked. */
  revokedJobId: string;
  /** The fresh USER who invoked the three jobs. */
  invokedBy: string;
  workId?: string;
  workVersionId?: string;
  /** The own job's work version's storage: its upload grant is `<cdnKey>/` on `cdn`. */
  cdn?: string;
  cdnKey?: string;
  /** The other job's own work version, on another work, and its key. */
  otherWorkId?: string;
  otherWorkVersionId?: string;
  otherCdnKey?: string;
  siteName?: string;
  submissionId?: string;
  /** The check run on the own job's work version, and on the other job's. */
  runId?: string;
  otherRunId?: string;
  /** The submission states the type's jobs name (a suite's `machine_fixtures`). */
  states?: string[];
};

export type MachineSigning = {
  handshakeIssuer: string;
  handshakeSecret: string;
  keys: MachineTokenKeys;
  profiles: ReadonlyMap<string, TokenProfile>;
  /**
   * The audience `${IDENTITY_TOKEN}` is minted for (the SCMS test config's
   * `api.platformIdentity.audiences[0]` in the sweep).
   */
  identityAudience?: string;
  /** Seconds since the epoch; defaults to now. */
  now?: number;
};

/** Expired tokens expired this long ago. */
const EXPIRED_AGO_SECONDS = 60;
/** An HS256 secret no SCMS config holds, for a legacy token signed with the wrong key. */
const UNTRUSTED_HANDSHAKE_SECRET = 'machine-placeholder-untrusted-secret';

/**
 * The job types the placeholders need seeded jobs for, sorted. With `link`, only those whose
 * placeholders name a work version (`work`: WORK_ID, WORK_VERSION_ID, CDN, CDN_KEY, RUN_ID), a
 * submission (`submission`: SUBMISSION_ID) or a check run on the work version (`run`: RUN_ID) to
 * link the own job to.
 */
export function fixtureJobTypes(
  placeholders: MachinePlaceholder[],
  link?: 'work' | 'submission' | 'run',
): string[] {
  const types = new Set<string>();
  for (const p of placeholders) {
    if (p.kind === 'cron-token' || p.kind === 'legacy-cron-token') continue;
    // A worker identity names no job: the row's URL does
    if (p.kind === 'identity-token') continue;
    if (
      link === 'work' &&
      !(
        p.kind === 'id' &&
        ['WORK_ID', 'WORK_VERSION_ID', 'CDN', 'CDN_KEY', 'RUN_ID'].includes(p.field)
      )
    ) {
      continue;
    }
    if (link === 'run' && !(p.kind === 'id' && p.field === 'RUN_ID')) continue;
    if (link === 'submission' && !(p.kind === 'id' && p.field === 'SUBMISSION_ID')) continue;
    types.add(p.jobType);
  }
  return [...types].sort();
}

function fixtureFor(
  fixtures: ReadonlyMap<string, MachineFixture>,
  p: { text: string; jobType: string },
) {
  const fixture = fixtures.get(p.jobType);
  if (!fixture) throw new Error(`${p.text}: no job of type ${p.jobType} was seeded`);
  return fixture;
}

function jobIdFor(fixture: MachineFixture, variant: TokenVariant): string {
  if (variant === 'other-job') return fixture.otherJobId;
  if (variant === 'finished-job') return fixture.finishedJobId;
  if (variant === 'revoked') return fixture.revokedJobId;
  return fixture.jobId;
}

/** The work version a variant's job is linked to: the other job's own, else the own job's. */
function workFor(fixture: MachineFixture, variant: TokenVariant | 'own') {
  const other = variant === 'other-job';
  const workVersionId = other ? fixture.otherWorkVersionId : fixture.workVersionId;
  const cdnKey = other ? fixture.otherCdnKey : fixture.cdnKey;
  return {
    workId: other ? fixture.otherWorkId : fixture.workId,
    workVersionId,
    cdn: fixture.cdn,
    cdnKey,
    upload: fixture.cdn && cdnKey ? { cdn: fixture.cdn, keyPrefix: cdnKey } : undefined,
    runId: other ? fixture.otherRunId : fixture.runId,
  };
}

/** Same kid, another Ed25519 private key: the server's verifier fails on the signature. */
async function untrustedKeys(keys: MachineTokenKeys): Promise<MachineTokenKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  return { ...keys, privateKey: pair.privateKey };
}

async function jobToken(
  p: Extract<MachinePlaceholder, { kind: 'job-token' }>,
  fixture: MachineFixture,
  signing: MachineSigning,
  now: number,
): Promise<string> {
  const profile = signing.profiles.get(p.jobType);
  if (!profile) throw new Error(`${p.text}: job type ${p.jobType} has no token profile`);
  const keys = p.variant === 'other-key' ? await untrustedKeys(signing.keys) : signing.keys;
  const mintedAt = p.variant === 'expired' ? now - profile.ttlSeconds - EXPIRED_AGO_SECONDS : now;
  const work = workFor(fixture, p.variant);
  const { token } = await mintJobToken(
    {
      id: jobIdFor(fixture, p.variant),
      type: p.jobType,
      invokedBy: fixture.invokedBy,
      workId: work.workId,
      workVersionId: work.workVersionId,
      upload: work.upload,
      submissionId: fixture.submissionId,
      runId: work.runId,
      states: fixture.states,
      tokenVersion: 1,
    },
    profile,
    keys,
    { now: mintedAt },
  );
  return token;
}

function legacyHandshake(
  p: Extract<MachinePlaceholder, { kind: 'legacy-handshake' }>,
  fixture: MachineFixture,
  signing: MachineSigning,
  now: number,
): string {
  const audience =
    p.variant === 'wrong-aud' ? (p.jobType === 'CHECK' ? 'CONVERTER_TASK' : 'CHECK') : p.jobType;
  return createHandshakeToken(
    jobIdFor(fixture, p.variant),
    audience,
    signing.handshakeIssuer,
    p.variant === 'other-key' ? UNTRUSTED_HANDSHAKE_SECRET : signing.handshakeSecret,
    p.variant === 'expired' ? now - EXPIRED_AGO_SECONDS : undefined,
  );
}

/** An unlisted service account, for `other-email`. */
const UNLISTED_WORKER = {
  email: 'unlisted-worker@scms-test.iam.gserviceaccount.com',
  sub: '100000000000000000999',
};

/** A Google-shaped identity token from the test identity issuer. */
async function identityToken(
  p: Extract<MachinePlaceholder, { kind: 'identity-token' }>,
  signing: MachineSigning,
  now: number,
): Promise<string> {
  const aud = signing.identityAudience;
  if (!aud) throw new Error(`${p.text}: the signing has no identity audience`);
  switch (p.variant) {
    case 'own':
      return identity.token({ aud }, { now });
    case 'wrong-aud':
      return identity.token({ aud: 'https://worker-push-endpoint.a.run.app' }, { now });
    case 'other-email':
      return identity.token({ aud, ...UNLISTED_WORKER }, { now });
    case 'other-key':
      return identity.token({ aud }, { key: 'other', now });
    case 'expired':
      // Issued an hour and a minute ago: a minute past exp, beyond the verifier's 30 s tolerance
      return identity.token({ aud }, { now: now - 3600 - EXPIRED_AGO_SECONDS });
    case 'unverified':
      return identity.token({ aud, email_verified: false }, { now });
  }
}

type FixtureTokenDetails = {
  ver: number;
  authorization_details: AuthorizationDetail[];
  nonce_sha256: string;
};

/**
 * `Job.token_details` for each seeded job of a fixture, as a dispatch for exchange
 * writes them: the profile's details for that job (the own and other jobs with their own work
 * versions), at token version 1, and the hash of the job's `testExchangeNonce`. None for a
 * type with no profile.
 */
export function fixtureTokenDetails(
  fixture: MachineFixture,
  profile: TokenProfile | undefined,
): Map<string, FixtureTokenDetails> {
  const out = new Map<string, FixtureTokenDetails>();
  if (!profile) return out;
  for (const variant of ['own', 'other-job', 'finished-job', 'revoked'] as const) {
    const work = workFor(fixture, variant);
    const id = jobIdFor(fixture, variant);
    out.set(id, {
      ver: 1,
      authorization_details: profile.details({
        id,
        type: fixture.jobType,
        invokedBy: fixture.invokedBy,
        workId: work.workId,
        workVersionId: work.workVersionId,
        upload: work.upload,
        submissionId: fixture.submissionId,
        runId: work.runId,
        states: fixture.states,
      }),
      // The hash of the nonce the dispatch would have published (`${EXCHANGE_NONCE}`)
      nonce_sha256: exchangeNonceHash(testExchangeNonce(id)),
    });
  }
  return out;
}

function idValue(p: Extract<MachinePlaceholder, { kind: 'id' }>, fixture: MachineFixture): string {
  const work = workFor(fixture, p.variant);
  const value = {
    JOB_ID: jobIdFor(fixture, p.variant),
    WORK_ID: work.workId,
    WORK_VERSION_ID: work.workVersionId,
    CDN: work.cdn,
    CDN_KEY: work.cdnKey,
    SITE_NAME: fixture.siteName,
    SUBMISSION_ID: fixture.submissionId,
    EXCHANGE_NONCE: testExchangeNonce(jobIdFor(fixture, p.variant)),
    RUN_ID: work.runId,
  }[p.field];
  if (!value) throw new Error(`${p.text}: the ${p.jobType} fixture has no ${p.field}`);
  return value;
}

/** The value of every placeholder, keyed by its text. Throws on a job type with no fixture or no profile. */
export async function mintPlaceholderValues(
  placeholders: MachinePlaceholder[],
  fixtures: ReadonlyMap<string, MachineFixture>,
  signing: MachineSigning,
): Promise<Map<string, string>> {
  const now = signing.now ?? Math.floor(Date.now() / 1000);
  const values = new Map<string, string>();
  for (const p of placeholders) {
    if (values.has(p.text)) continue;
    switch (p.kind) {
      case 'job-token':
        values.set(p.text, await jobToken(p, fixtureFor(fixtures, p), signing, now));
        break;
      case 'legacy-handshake':
        values.set(p.text, legacyHandshake(p, fixtureFor(fixtures, p), signing, now));
        break;
      case 'cron-token': {
        const { token } = await mintCronToken({ method: p.method, path: p.path }, signing.keys, {
          now,
        });
        values.set(p.text, token);
        break;
      }
      case 'legacy-cron-token':
        values.set(
          p.text,
          createScopedHandshakeToken(
            cronEndpointScope(p.method, p.path),
            signing.handshakeIssuer,
            signing.handshakeSecret,
          ),
        );
        break;
      case 'queue-stamp': {
        const fixture = fixtureFor(fixtures, p);
        const { token } = await mintQueueStamp(
          { id: fixture.jobId, type: p.jobType },
          signing.keys,
          {
            now,
          },
        );
        values.set(p.text, token);
        break;
      }
      case 'id':
        values.set(p.text, idValue(p, fixtureFor(fixtures, p)));
        break;
      case 'identity-token':
        values.set(p.text, await identityToken(p, signing, now));
        break;
    }
  }
  return values;
}

/**
 * Whether a placeholder's value depends on when it is minted: every token with an expiry
 * (job tokens, cron tokens, legacy handshakes, legacy cron tokens and identity tokens). The sweep mints these again
 * when each row runs, so a row's meaning does not depend on how long the sweep has run: an
 * `expired` job token is a minute past its exp (inside the 5-minute renewal grace) when it is sent,
 * and a cron token (15 minutes) never expires mid-sweep. Ids and queue stamps (no expiry) keep the
 * value minted at seed time.
 */
export function isMintedWhenUsed(p: MachinePlaceholder): boolean {
  return (
    p.kind === 'job-token' ||
    p.kind === 'cron-token' ||
    p.kind === 'legacy-handshake' ||
    p.kind === 'legacy-cron-token' ||
    p.kind === 'identity-token'
  );
}

/**
 * The values for one row (its url, body and headers as `texts`): `seeded` (minted once, before any
 * test), with each placeholder the row names that `isMintedWhenUsed` minted again at
 * `signing.now` (default: now). `placeholders` are the sweep's, so an unknown one still fails at
 * load time; a row naming none to mint gets `seeded` itself.
 */
export async function placeholderValuesForRow(
  texts: (string | undefined)[],
  placeholders: MachinePlaceholder[],
  seeded: ReadonlyMap<string, string>,
  fixtures: ReadonlyMap<string, MachineFixture>,
  signing: MachineSigning,
): Promise<ReadonlyMap<string, string>> {
  const named = new Set(
    texts.flatMap((text) => (text ? parseMachinePlaceholders(text).map((p) => p.text) : [])),
  );
  const toMint = placeholders.filter((p) => named.has(p.text) && isMintedWhenUsed(p));
  if (toMint.length === 0) return seeded;
  const fresh = await mintPlaceholderValues(toMint, fixtures, signing);
  return new Map([...seeded, ...fresh]);
}
