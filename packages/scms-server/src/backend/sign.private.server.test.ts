// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { Context } from './context.server.js';
import { signCdnHost } from './sign.private.server.js';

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
