// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { caught } from '../../testing/index.js';
import {
  assertEtlMayRegisterOnCdn,
  isEtlAllowedCdn,
  type EtlCdnConfig,
} from './register-work-cdn.server.js';

const EXTRACT = 'https://extract.storage.test/preprints';

const api: EtlCdnConfig = {
  knownBucketInfoMap: {
    staging: { uri: 'staging' },
    hashstore: { uri: 'hashstore' },
    tmp: { uri: 'tmp', cdn: 'https://tmp.scms.test/' },
    cdn: { uri: 'cdn', cdn: 'https://cdn.scms.test/' },
    prv: { uri: 'prv', cdn: 'https://prv.scms.test/' },
    pub: { uri: 'pub', cdn: 'https://pub.scms.test/' },
  } as EtlCdnConfig['knownBucketInfoMap'],
  etl: { allowedCdns: [EXTRACT, 'https://extract.storage.test/reviews/'] },
};

async function status(config: EtlCdnConfig, cdn: string): Promise<number | 'ok'> {
  const thrown = await caught(async () => assertEtlMayRegisterOnCdn(config, cdn));
  if (thrown instanceof Response) {
    expect(await thrown.text()).toContain('Unknown cdn');
    return thrown.status;
  }
  if (thrown) throw thrown;
  return 'ok';
}

describe('isEtlAllowedCdn', () => {
  test('matches an entry with or without a trailing slash, on either side', () => {
    expect(isEtlAllowedCdn([EXTRACT], EXTRACT)).toBe(true);
    expect(isEtlAllowedCdn([EXTRACT], `${EXTRACT}/`)).toBe(true);
    expect(isEtlAllowedCdn([`${EXTRACT}/`], EXTRACT)).toBe(true);
    expect(isEtlAllowedCdn([`${EXTRACT}//`], `${EXTRACT}/`)).toBe(true);
  });

  test('matches whole roots only', () => {
    expect(isEtlAllowedCdn([EXTRACT], `${EXTRACT}-other`)).toBe(false);
    expect(isEtlAllowedCdn([EXTRACT], `${EXTRACT}/sub`)).toBe(false);
    expect(isEtlAllowedCdn([EXTRACT], 'https://extract.storage.test/')).toBe(false);
    expect(isEtlAllowedCdn([EXTRACT], 'https://extract.storage.test.evil.test/preprints')).toBe(
      false,
    );
  });

  test('no list, an empty list or an empty entry matches nothing', () => {
    expect(isEtlAllowedCdn(undefined, EXTRACT)).toBe(false);
    expect(isEtlAllowedCdn([], EXTRACT)).toBe(false);
    expect(isEtlAllowedCdn(['', '/'], '')).toBe(false);
    expect(isEtlAllowedCdn(['', '/'], '/')).toBe(false);
    expect(isEtlAllowedCdn(['//'], '//')).toBe(false);
  });
});

describe('assertEtlMayRegisterOnCdn', () => {
  test('an allowlisted cdn is accepted, with and without a trailing slash', async () => {
    expect(await status(api, EXTRACT)).toBe('ok');
    expect(await status(api, `${EXTRACT}/`)).toBe('ok');
    expect(await status(api, 'https://extract.storage.test/reviews')).toBe('ok');
  });

  test('one of the deployment’s CDN buckets is accepted as before', async () => {
    expect(await status(api, 'https://prv.scms.test/')).toBe('ok');
    expect(await status(api, 'https://pub.scms.test')).toBe('ok');
    expect(
      await status({ knownBucketInfoMap: api.knownBucketInfoMap }, 'https://cdn.scms.test/'),
    ).toBe('ok');
  });

  test('a cdn neither allowlisted nor a CDN bucket is refused (400 Unknown cdn)', async () => {
    expect(await status(api, 'https://evil.test/')).toBe(400);
    expect(await status(api, `${EXTRACT}/sub`)).toBe(400);
    expect(await status(api, 'not a url')).toBe(400);
  });

  test('without an allowlist, an external cdn is refused (400 Unknown cdn)', async () => {
    expect(await status({ knownBucketInfoMap: api.knownBucketInfoMap }, EXTRACT)).toBe(400);
    expect(await status({ ...api, etl: {} }, EXTRACT)).toBe(400);
  });

  test('buckets with no CDN (staging, hashstore) stay refused', async () => {
    const withHashstoreCdn = {
      ...api,
      knownBucketInfoMap: {
        ...api.knownBucketInfoMap,
        hashstore: { uri: 'hashstore', cdn: 'https://hashstore.scms.test/' },
      },
    } as EtlCdnConfig;
    expect(await status(withHashstoreCdn, 'https://hashstore.scms.test/')).toBe(400);
  });
});
