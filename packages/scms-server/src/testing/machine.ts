/**
 * Scoped machine tokens for tests: real tokens minted by the SCMS's own
 * minters with the test keys, hand-made JWSs for the refusal cases, and job rows for the verifier's
 * lookup.
 *
 * The test key is `TEST_MACHINE_KEYS` (the same PEM as the SCMS test config). The `other` key is
 * generated when this module loads: it signs under the test `kid`, so its tokens fail on the
 * signature.
 */
import { createHmac, createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { JobStatus } from '@curvenote/scms-db';
import type { ProfileJob, TokenProfile } from '@curvenote/scms-core/server';
import {
  loadMachineTokenKeys,
  mintCronToken,
  mintJobToken,
  mintQueueStamp,
  type JobTokenLookup,
  type JobTokenRow,
  type MachineTokenKeys,
} from '../backend/machine-tokens/index.js';
import type { DelegationFacts } from '../backend/jobs/profiles/delegation.js';
import { testConfig } from './contexts.js';
import { TEST_MACHINE_KEYS } from './tokens.js';

type KeyChoice = 'test' | 'other';

/**
 * The raw job token verifier, for tests that check a minted token: the package index does not
 * export it, so no route can take a job token past the opt-ins the guards list.
 */
export { verifyJobToken } from '../backend/machine-tokens/verify.server.js';

const testPrivateKey: KeyObject = createPrivateKey(TEST_MACHINE_KEYS.privateKeyPem);
const otherPair = generateKeyPairSync('ed25519');

let testKeys: Promise<MachineTokenKeys> | undefined;

async function keysFor(choice: KeyChoice = 'test'): Promise<MachineTokenKeys> {
  testKeys ??= loadMachineTokenKeys(testConfig()).then((keys) => {
    if (!keys) throw new Error('testConfig() has no api.machineTokens');
    return keys;
  });
  const keys = await testKeys;
  if (choice === 'test') return keys;
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    otherPair.privateKey.export({ type: 'pkcs8', format: 'der' }),
    { name: 'Ed25519' },
    false,
    ['sign'],
  );
  return { ...keys, privateKey };
}

/** The job token profile tests use when they name none: job `update` only, renewable, one hour. */
export function testTokenProfile(
  jobType: string,
  overrides: Partial<Omit<TokenProfile, 'jobType'>> = {},
): TokenProfile {
  return {
    jobType,
    client: 'test-worker',
    ttlSeconds: 3600,
    renewable: true,
    details: (job) => [{ type: 'job', id: job.id, actions: ['update'] }],
    ...overrides,
  };
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

export const machine = {
  /** The test key set, as `loadMachineTokenKeys(testConfig())` builds it. */
  keys(): Promise<MachineTokenKeys> {
    return keysFor('test');
  },

  /**
   * A job token from `mintJobToken`. `invokedBy` defaults to `user-invoker`, `tokenVersion` to 1
   * and the profile to `testTokenProfile(job.type)`. `now` is in seconds.
   */
  async jobToken(
    job: Partial<ProfileJob> & { id: string; type: string },
    opts: { tokenVersion?: number; profile?: TokenProfile; now?: number; key?: KeyChoice } = {},
  ): Promise<string> {
    const keys = await keysFor(opts.key);
    const profile = opts.profile ?? testTokenProfile(job.type);
    const { token } = await mintJobToken(
      { invokedBy: 'user-invoker', ...job, tokenVersion: opts.tokenVersion ?? 1 },
      profile,
      keys,
      { now: opts.now },
    );
    return token;
  },

  /** A cron token from `mintCronToken`. `now` is in seconds. */
  async cronToken(
    endpoint: { method: string; path: string },
    opts: { now?: number; key?: KeyChoice } = {},
  ): Promise<string> {
    const { token } = await mintCronToken(endpoint, await keysFor(opts.key), { now: opts.now });
    return token;
  },

  /** A queue stamp from `mintQueueStamp`; `secret` signs it with another HS256 secret. */
  async queueStamp(
    job: { id: string; type: string },
    opts: { secret?: string; now?: number } = {},
  ): Promise<string> {
    const keys = await keysFor('test');
    const signing = opts.secret
      ? { ...keys, queueStampKey: new TextEncoder().encode(opts.secret) }
      : keys;
    const { token } = await mintQueueStamp(job, signing, { now: opts.now });
    return token;
  },

  /**
   * A compact JWS with exactly this header and these claims, whatever they say. `key` picks the
   * signature: Ed25519 with the test or the other key (default test), HMAC-SHA256 keyed with the
   * test public key's PEM text (the alg-confusion attack), or none (an empty signature).
   */
  async craftedJws(
    header: Record<string, unknown>,
    claims: Record<string, unknown>,
    opts: { key?: KeyChoice | 'hs256-public-key' | 'none' } = {},
  ): Promise<string> {
    const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
    const data = Buffer.from(input);
    let signature: Buffer;
    switch (opts.key ?? 'test') {
      case 'test':
        signature = sign(null, data, testPrivateKey);
        break;
      case 'other':
        signature = sign(null, data, otherPair.privateKey);
        break;
      case 'hs256-public-key':
        signature = createHmac('sha256', TEST_MACHINE_KEYS.publicKeyPem).update(data).digest();
        break;
      case 'none':
        signature = Buffer.alloc(0);
        break;
    }
    return `${input}.${base64url(signature)}`;
  },

  /** The token with a new payload and its original signature. */
  tampered(token: string, claims: Record<string, unknown>): string {
    const [header, , signature] = token.split('.');
    return `${header}.${base64url(JSON.stringify(claims))}.${signature}`;
  },
};

/** A job row as the verifier's lookup returns it. Defaults: CONVERTER_TASK, RUNNING, version 1. */
export function jobRow(opts: Partial<JobTokenRow> & { id: string }): JobTokenRow {
  return {
    job_type: 'CONVERTER_TASK',
    status: JobStatus.RUNNING,
    token_version: 1,
    ...opts,
  };
}

/** A job lookup over rows held in memory; `put` adds or replaces one. */
export function memoryJobLookup(
  rows: JobTokenRow[] = [],
): JobTokenLookup & { put(row: JobTokenRow): void } {
  const byId = new Map(rows.map((row) => [row.id, { ...row }]));
  return {
    async find(jobId: string) {
      const row = byId.get(jobId);
      return row ? { ...row } : null;
    },
    put(row: JobTokenRow) {
      byId.set(row.id, { ...row });
    },
  };
}

/**
 * Delegation facts held in memory, as a caller would load them from the database: each work
 * version's, submission's and check run's work (and a submission's site), and each work version's
 * stored files (`cdn` + `cdnKey`).
 */
export function memoryDelegationFacts(
  data: {
    workVersions?: Record<string, string>;
    submissions?: Record<string, { siteId: string; workId: string | null }>;
    checkRuns?: Record<string, string>;
    uploads?: { cdn: string; cdnKey: string; workId: string }[];
  } = {},
): DelegationFacts {
  const own = <T>(table: Record<string, T> | undefined, key: string): T | null =>
    table && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
  return {
    async workOfWorkVersion(id) {
      return own(data.workVersions, id);
    },
    async submission(id) {
      const found = own(data.submissions, id);
      return found ? { ...found } : null;
    },
    async workOfCheckRun(id) {
      return own(data.checkRuns, id);
    },
    async worksUnderUploadPrefix(cdn, keyPrefix) {
      const works = (data.uploads ?? [])
        .filter((upload) => upload.cdn === cdn)
        .filter((upload) => {
          const area = `${upload.cdnKey}/`;
          return area.startsWith(keyPrefix) || keyPrefix.startsWith(area);
        })
        .map((upload) => upload.workId);
      return [...new Set(works)];
    },
  };
}
