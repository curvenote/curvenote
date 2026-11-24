/**
 * Google-shaped identity tokens for tests: what a Cloud Run worker's metadata server
 * returns for its service account, signed RS256 by a test-only key instead of Google's.
 *
 * `TEST_IDENTITY_ISSUER` is a fixed, test-only RSA key. The SCMS test config trusts its public
 * half (`api.platformIdentity.testJwks` in platform/scms/.app-config.test.yml), so the persona
 * sweep and the contract specs can sign tokens the test server verifies. The build refuses
 * `testJwks` outside test, ci-test and development, and so does the verifier, so this key can
 * never be trusted by a deployment. The `other` key is
 * generated when this module loads: it signs under the test `kid`, so its tokens fail on the
 * signature.
 */
import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import type { JSONWebKeySet, JWK } from 'jose';
import { TEST_IDS } from './users.js';

/** Test-only RSA key (2048 bits), generated for the SCMS tests; never used outside them. */
const TEST_IDENTITY_PRIVATE_JWK = {
  kty: 'RSA',
  n: 'ngUpX_tZ8OZood3GAzm9YbB1nJfmJUHfUpFMccZidAZ15wlFv7HRJhXfwruXpH5NIy0kqpWXq4gSfG5Dcy8OSGiKDlIC-UuGHwvAslLeP9T5ZOeLDboGTN5QgGjX-ru3diAawQJp80WS_1t2ef_W8H0acp6wo2bYtw6dJ_1bM7BP2fi6uQzL-9R_g2knBUJl3jp8w2L5cwPafJUAUsKYy_DfMetX5y5DwIomE1frN_JN1JUtHj_EEn2OzbfLs8FjES5J-7seTEaFLA2c-UPC4Uyd4hVeNJTiRxzYA-JR1u-ueHTCjjRQ9I9A6-gofivn4kfwTSK5-AGsvOZLUZpNGw',
  e: 'AQAB',
  d: 'R-89mI4JsZqSAy28GHfOeIwl3jVf9ZH5IdM3I4wWAY93WMdl0xAVj-rhQ_q125ILd3nzeRxEQTfegnqHhgXj0J6WSlKXO_lfgv6MqCEFP7WqGn81U_hdKd0CdJJFz8RojgOrajW5GZ-QfWKbmooWxL-OrKME8j29ZgfnDu9M90gR01bnnuwDVAEyykFvb_iVBZpSHrBCeJdMJIL_yCSNwKRjUXGxircqLCJtrKFcJ4-mGBRW1aXg3KBFYe-BSW4NZ_BcCCBTxuGppRnwW0Y5lQ6fMba7XyCm7Ubcp6GRoJNlOoMr1wPwtgCHr2DWobXsIRLe3Jcb3zTTyAodvobBAQ',
  p: '30CCx86yOWIHgEUDG5ITXtCVEnOw3UhWgwIvmED8xffybM-BDHog2PYlYB3A77xuJnmdLSdo_B9eILk5rhRjOBrdH-kDR4QafWpBHrJHp--lzCglfuqrnckdS13TKiklGYxSnT0IcExSlhCT_dY5sxcgipSYUHoU0mSnJ62GqEE',
  q: 'tTMV2ko9LDJ7tndJl-fh8jeuPR23w28NEB8ntTxHewTaFOgPsJ_lcKp3xdjnYLpqT7AAOsb4Fl-_BBImqq7e1qoR6Caw8NtzBf__ASz_QXGSmcbKrHUJxW2X8fvdjA5VePMhw-OP3RIl3L8ThMjBIBaNssf8hAnJVkdPGfTM_ls',
  dp: 'iEbzzg4BQv_w_j6iQAEyK819Qe83Bkyy6nO6I-F_q0TISd18s-YVCPtwIzTmYjEOuBPCex60ejqXlbgbWoT9b_EOC_2Lz-r21Jm4uIkxLnUeKvpSsR-EtONgK3JRhUnqaKb8gxkPfqVIQGxMOkW7oPO8HHvKYk2zSh7A3nqRWUE',
  dq: 'mxJgNlPorGV7-Ll38xgRB3FdnZJMTWZBwLVZD0LKTd7mIJRFsTv2aQiKvniV8_M1voL6f1L-yG8ik4JRMyu7K-2aq5pJPaghdVYTz9bJkSF4fEBj_VmghiT3r7GEdjNiNMOm9vVOjrzUSGoCc1Y36ZVDqWh7lCin9T3L1YPq2Bc',
  qi: 'mTzgfsQWmVdPuULIHIOYbB0AcVYAbAO6E5xMcybE1YTmgIb4T_gFVCxGR-EFB1NcU6QTbv4Txc463xLciOz9CdSU0uI73sRh4jYBwSudWrdRiw7fwXsvG_AuMKgNY52iNL4H1AE8DFchsvquLgVTGBZoE29uOKcdYoWzGX9oEdQ',
} as const;

/** The test identity issuer: Google's issuer name, a test `kid`, and the worker it speaks for. */
export const TEST_IDENTITY_ISSUER = {
  issuer: 'https://accounts.google.com',
  kid: 'scms-test-identity-2026-11',
  /** The audience `testConfig` accepts: what a worker derives from a job URL on the test origin. */
  audience: `${TEST_IDS.origin}/v1`,
  /** The service account `identityConfig` lists for CONVERTER_TASK. */
  workerEmail: 'scms-test-converter@scms-test.iam.gserviceaccount.com',
  workerSub: '100000000000000000001',
} as const;

/** The public half of the test key, as the SCMS test config's `testJwks` holds it. */
export const TEST_IDENTITY_PUBLIC_JWK: JWK = Object.freeze({
  kty: 'RSA',
  n: TEST_IDENTITY_PRIVATE_JWK.n,
  e: TEST_IDENTITY_PRIVATE_JWK.e,
  kid: TEST_IDENTITY_ISSUER.kid,
  alg: 'RS256',
  use: 'sig',
});

const testPrivateKey = createPrivateKey({ key: { ...TEST_IDENTITY_PRIVATE_JWK }, format: 'jwk' });
const otherPair = generateKeyPairSync('rsa', { modulusLength: 2048 });

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

/** The JWK Set a verifier trusts for the test issuer. */
export function testIdentityJwks(): JSONWebKeySet {
  return { keys: [{ ...TEST_IDENTITY_PUBLIC_JWK }] };
}

/**
 * `api.platformIdentity` for `testConfig`: the test issuer's keys inline (`testJwks`), the test
 * audience, and the converter's service account allowed CONVERTER_TASK. `overrides` replace keys.
 */
export function identityConfig(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    audiences: [TEST_IDENTITY_ISSUER.audience],
    testJwks: testIdentityJwks(),
    workers: [
      {
        email: TEST_IDENTITY_ISSUER.workerEmail,
        sub: TEST_IDENTITY_ISSUER.workerSub,
        jobTypes: ['CONVERTER_TASK'],
      },
    ],
    ...overrides,
  };
}

export type IdentityKeyChoice = 'test' | 'other' | 'hs256-public-key' | 'none';

export const identity = {
  /**
   * The claims a Cloud Run metadata server puts in a `format=full` identity token for the test
   * worker, issued `now` (seconds, default the clock) for an hour. `claims` replace or (with
   * `undefined`) remove any of them.
   */
  claims(
    claims: Record<string, unknown> = {},
    opts: { now?: number } = {},
  ): Record<string, unknown> {
    const iat = opts.now ?? Math.floor(Date.now() / 1000);
    const out: Record<string, unknown> = {
      iss: TEST_IDENTITY_ISSUER.issuer,
      aud: TEST_IDENTITY_ISSUER.audience,
      azp: TEST_IDENTITY_ISSUER.workerSub,
      sub: TEST_IDENTITY_ISSUER.workerSub,
      email: TEST_IDENTITY_ISSUER.workerEmail,
      email_verified: true,
      iat,
      exp: iat + 3600,
      ...claims,
    };
    for (const [key, value] of Object.entries(claims)) if (value === undefined) delete out[key];
    return out;
  },

  /**
   * A compact JWS of `identity.claims(claims)`. `key` picks the signature: RS256 with the test key
   * (default) or the other key, HMAC-SHA256 keyed with the test public key's PEM (the
   * alg-confusion attack, header `HS256`), or none (`alg: none`, empty signature). `header`
   * replaces header fields.
   */
  async token(
    claims: Record<string, unknown> = {},
    opts: { key?: IdentityKeyChoice; header?: Record<string, unknown>; now?: number } = {},
  ): Promise<string> {
    const key = opts.key ?? 'test';
    const alg = key === 'hs256-public-key' ? 'HS256' : key === 'none' ? 'none' : 'RS256';
    const header = { alg, kid: TEST_IDENTITY_ISSUER.kid, typ: 'JWT', ...opts.header };
    const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(identity.claims(claims, { now: opts.now })))}`;
    const data = Buffer.from(input);
    let signature: Buffer;
    switch (key) {
      case 'test':
        signature = sign('sha256', data, testPrivateKey);
        break;
      case 'other':
        signature = sign('sha256', data, otherPair.privateKey);
        break;
      case 'hs256-public-key':
        signature = createHmac(
          'sha256',
          createPublicKey(testPrivateKey).export({ type: 'spki', format: 'pem' }).toString(),
        )
          .update(data)
          .digest();
        break;
      case 'none':
        signature = Buffer.alloc(0);
        break;
    }
    return `${input}.${base64url(signature)}`;
  },
};

/**
 * A fixed dispatch nonce for a seeded job (the persona sweep's `${EXCHANGE_NONCE:…}`), as
 * `dispatchTokenAttributes` would publish one: 43 base64url characters, a different one per job.
 * Fixtures store its SHA-256 in `token_details.nonce_sha256`.
 */
export function testExchangeNonce(jobId: string): string {
  return createHash('sha256').update(`scms-test-exchange-nonce:${jobId}`).digest('base64url');
}
