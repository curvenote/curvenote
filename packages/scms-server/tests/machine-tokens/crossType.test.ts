/**
 * Every token type against every verifier. Only the diagonal accepts: no token passes
 * as another type, and the new types never pass the legacy handshake verifier (and the other way
 * round). Legacy job and cron handshakes both pass `verifyHandshakeToken`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  verifyCronToken,
  verifyJobToken,
  verifyQueueStamp,
} from '../../src/backend/machine-tokens/index.js';
import { verifyHandshakeToken } from '../../src/backend/sign.handshake.server.js';
import { createPreviewToken } from '../../src/backend/sign.previews.server.js';
import {
  TEST_SECRETS,
  jobRow,
  legacy,
  machine,
  memoryJobLookup,
  userToken,
} from '../../src/testing/index.js';

const JOB = { id: 'job-1', type: 'CONVERTER_TASK' };
const ENDPOINT = { method: 'POST', path: '/v1/cron/tick' };

type TokenName =
  | 'queue stamp'
  | 'job token'
  | 'cron token'
  | 'legacy job handshake'
  | 'legacy cron handshake'
  | 'preview token'
  | 'session token';
type VerifierName =
  'verifyJobToken' | 'verifyCronToken' | 'verifyQueueStamp' | 'verifyHandshakeToken';

const TOKENS: Record<TokenName, () => Promise<string>> = {
  'queue stamp': () => machine.queueStamp(JOB),
  'job token': () => machine.jobToken(JOB),
  'cron token': () => machine.cronToken(ENDPOINT),
  'legacy job handshake': async () => legacy.jobToken(JOB.id, JOB.type),
  'legacy cron handshake': async () => legacy.cronToken('cron:tick'),
  'preview token': async () =>
    createPreviewToken('sub-1', TEST_SECRETS.previewIssuer, TEST_SECRETS.previewSecret),
  'session token': async () => userToken({ id: 'user-1' }),
};

const VERIFIERS: Record<VerifierName, (token: string) => Promise<boolean>> = {
  async verifyJobToken(token) {
    const jobs = memoryJobLookup([jobRow({ id: JOB.id })]);
    return (await verifyJobToken(token, await machine.keys(), { jobs })).ok;
  },
  async verifyCronToken(token) {
    return (await verifyCronToken(token, await machine.keys())).ok;
  },
  async verifyQueueStamp(token) {
    const message = { job_id: JOB.id, job_type: JOB.type };
    return (await verifyQueueStamp(token, await machine.keys(), message)).ok;
  },
  async verifyHandshakeToken(token) {
    try {
      verifyHandshakeToken(token, TEST_SECRETS.handshakeIssuer, TEST_SECRETS.handshakeSecret);
      return true;
    } catch {
      return false;
    }
  },
};

const ACCEPTS: Record<TokenName, VerifierName | null> = {
  'queue stamp': 'verifyQueueStamp',
  'job token': 'verifyJobToken',
  'cron token': 'verifyCronToken',
  'legacy job handshake': 'verifyHandshakeToken',
  'legacy cron handshake': 'verifyHandshakeToken',
  'preview token': null,
  'session token': null,
};

describe('cross-type: only the diagonal accepts', () => {
  beforeEach(() => {
    // The legacy verifier logs each refusal (unchanged behaviour); keep the output quiet.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const cases = (Object.keys(TOKENS) as TokenName[]).flatMap((token) =>
    (Object.keys(VERIFIERS) as VerifierName[]).map((verifier) => [token, verifier] as const),
  );

  it.each(cases)('%s × %s', async (tokenName, verifierName) => {
    const token = await TOKENS[tokenName]();
    const accepted = await VERIFIERS[verifierName](token);
    expect(accepted).toBe(ACCEPTS[tokenName] === verifierName);
  });
});
