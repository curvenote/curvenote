// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { Context } from './context.server.js';
import {
  getSignedCDNQuery,
  signCdnHost,
  signPrivateUrls,
  signSubmissionAssets,
} from './sign.private.server.js';

const ctx = {
  $config: {
    api: {
      privateCDNSigningInfo: {
        'prv.curvenote.com': { keyName: 'prv-key', key: Buffer.from('secret').toString('base64') },
      },
    },
  },
  privateCdnUrls: () => new Set(['https://prv.curvenote.com/']),
} as unknown as Context;

describe('signCdnHost', () => {
  it('leaves a public CDN location unsigned', () => {
    const host = { cdn: 'https://cdn.curvenote.com/', key: 'abc.123' };
    expect(signCdnHost(ctx, host)).toEqual(host);
  });

  it('signs a private CDN location for the folder of its key', () => {
    const signed = signCdnHost(ctx, { cdn: 'https://prv.curvenote.com', key: 'abc.123' });
    const prefix = Buffer.from('https://prv.curvenote.com/abc/123/').toString('base64url');
    expect(signed.query).toContain(`URLPrefix=${prefix}`);
    expect(signed.query).toContain('KeyName=prv-key');
  });
});

/**
 * Private URL signing signs a work version's own folder, never a bare prefix.
 * A key is signed when it is a UUID; `sub/<submission id>/` is a submission's assets folder
 * (`signSubmissionAssets`), never a work version's key. Keys that the ETL pipeline registers are article-folder paths of two
 * or more segments (`Imported_Folder/May_2024/10.1101/…`), and older keys use dots for folders
 * (`abc.123`), so those still sign; a single segment that is not a UUID (`sub`, `a`), anything
 * under `sub/` but a submission's folder, and a path with an empty, `.` or `..` segment never do.
 * The signing key is the one for the URL's exact hostname, not one whose name it contains.
 */
describe('what private signing signs', () => {
  const UUID = '0190c3a4-0000-7000-8000-00000000000a';
  const SUB = '0190c3a4-0000-7000-8000-000000000001';
  const two = {
    $config: {
      api: {
        privateCDNSigningInfo: {
          'prv.curvenote.com': {
            keyName: 'prv-key',
            key: Buffer.from('secret').toString('base64'),
          },
          'prv2.curvenote.com': {
            keyName: 'prv2-key',
            key: Buffer.from('other').toString('base64'),
          },
        },
        knownBucketInfoMap: { prv: { cdn: 'https://prv.curvenote.com/' } },
      },
    },
    privateCdnUrls: () => new Set(['https://prv.curvenote.com/', 'https://prv2.curvenote.com/']),
  } as unknown as Context;
  const prefixOf = (query: string | undefined) => {
    const match = /URLPrefix=([^&]+)/.exec(query ?? '');
    return match ? Buffer.from(match[1], 'base64url').toString() : undefined;
  };

  it('signs a UUID key on the private CDN for its folder', () => {
    const signed = signCdnHost(two, { cdn: 'https://prv.curvenote.com/', key: UUID });
    expect(prefixOf(signed.query)).toBe(`https://prv.curvenote.com/${UUID}/`);
    const urls = signPrivateUrls(
      two,
      { cdn: 'https://prv.curvenote.com', key: UUID },
      'https://api/thumb',
      'https://api/social',
    );
    expect(prefixOf(urls.host.query)).toBe(`https://prv.curvenote.com/${UUID}/`);
    expect(urls.thumbnail).toContain('Signature=');
  });

  it('still signs an ETL article-folder key and a dotted legacy key', () => {
    const etl = 'Imported_Folder/May_2024/10.1101/2024.05.01.123456';
    expect(prefixOf(signCdnHost(two, { cdn: 'https://prv.curvenote.com/', key: etl }).query)).toBe(
      'https://prv.curvenote.com/Imported_Folder/May_2024/10/1101/2024/05/01/123456/',
    );
    expect(
      prefixOf(signCdnHost(two, { cdn: 'https://prv.curvenote.com/', key: 'abc.123' }).query),
    ).toBe('https://prv.curvenote.com/abc/123/');
  });

  const bare = [
    'sub',
    `sub.${SUB}`,
    `sub/${SUB}`,
    `sub/${SUB}/x`,
    'a',
    'Imported_Folder',
    '',
    '.',
    '..',
    `${UUID}/..`,
    `a/../${UUID}`,
    `a//b`,
    `..${UUID}`,
  ];
  for (const key of bare) {
    it(`key ${JSON.stringify(key)} is never signed (no query on any link)`, () => {
      const host = { cdn: 'https://prv.curvenote.com/', key };
      expect(signCdnHost(two, host).query).toBeUndefined();
      const urls = signPrivateUrls(two, host, 'https://api/thumb', 'https://api/social');
      expect(urls.host.query).toBeUndefined();
      expect(urls.thumbnail).toBe('https://api/thumb');
      expect(urls.social).toBe('https://api/social');
      expect(urls.config).not.toContain('Signature=');
    });
  }

  // A key whose first folder is a UUID is a work version's own folder only when the UUID is the
  // whole key, so `<uuid>/files` (or `<uuid>.files`) is never signed.
  const underUuid = [
    `${UUID}/files`,
    `${UUID}.files`,
    `${UUID}/files/more`,
    `${UUID.toUpperCase()}/files`,
    `${UUID}/${UUID}`,
  ];
  for (const key of underUuid) {
    it(`key ${JSON.stringify(key)} (a folder under a UUID) is never signed`, () => {
      const host = { cdn: 'https://prv.curvenote.com/', key };
      expect(signCdnHost(two, host).query).toBeUndefined();
      const urls = signPrivateUrls(two, host, 'https://api/thumb', 'https://api/social');
      expect(urls.host.query).toBeUndefined();
      expect(urls.config).not.toContain('Signature=');
    });
  }

  it('still signs a UUID key in either case for its own folder', () => {
    const upper = UUID.toUpperCase();
    const signed = signCdnHost(two, { cdn: 'https://prv.curvenote.com/', key: upper });
    expect(prefixOf(signed.query)).toBe(`https://prv.curvenote.com/${upper}/`);
  });

  it('signs a legacy key for exactly its whole folder, never a shorter prefix', () => {
    const host = { cdn: 'https://prv.curvenote.com', key: 'Batch_01/10.1101/2024.05.01.111111' };
    const whole = 'https://prv.curvenote.com/Batch_01/10/1101/2024/05/01/111111/';
    expect(prefixOf(signCdnHost(two, host).query)).toBe(whole);
    const urls = signPrivateUrls(two, host, 'https://api/thumb', 'https://api/social');
    expect(prefixOf(urls.host.query)).toBe(whole);
    expect(urls.config).toBe(`${whole}config.json?${urls.host.query}`);
  });

  it("signs a submission's assets folder, and only that shape under sub/", () => {
    expect(prefixOf(signSubmissionAssets(two, SUB))).toBe(`https://prv.curvenote.com/sub/${SUB}/`);
    expect(getSignedCDNQuery(two, 'https://prv.curvenote.com/sub/')).toBe('');
  });

  it('never signs the CDN root', () => {
    expect(getSignedCDNQuery(two, 'https://prv.curvenote.com/')).toBe('');
    expect(getSignedCDNQuery(two, 'https://prv.curvenote.com')).toBe('');
  });

  it('NIT 10: picks the signing key by exact hostname, not by a host named elsewhere in the URL', () => {
    const query = getSignedCDNQuery(two, `https://prv2.curvenote.com/${UUID}/prv.curvenote.com/`);
    expect(query).toContain('KeyName=prv2-key');
    expect(prefixOf(query)).toBe(`https://prv2.curvenote.com/${UUID}/prv.curvenote.com/`);
    expect(getSignedCDNQuery(two, `https://evil.test/prv.curvenote.com/${UUID}/`)).toBe('');
    expect(getSignedCDNQuery(two, `https://prv.curvenote.com.evil.test/${UUID}/`)).toBe('');
    expect(getSignedCDNQuery(two, `https://evil.test/?h=prv.curvenote.com/${UUID}/`)).toBe('');
  });
});
