/** `peekTokenType` reads the header only, to pick a verifier. */
import { describe, expect, it } from 'vitest';
import { peekTokenType } from '../../src/backend/machine-tokens/index.js';
import { legacy, machine, userToken } from '../../src/testing/index.js';

describe('peekTokenType', () => {
  it('names each type', async () => {
    expect(peekTokenType(await machine.queueStamp({ id: 'job-1', type: 'PUBLISH' }))).toBe('queue');
    expect(peekTokenType(await machine.jobToken({ id: 'job-1', type: 'CONVERTER_TASK' }))).toBe(
      'job',
    );
    expect(peekTokenType(await machine.cronToken({ method: 'POST', path: '/v1/cron/tick' }))).toBe(
      'cron',
    );
  });

  it('a JWT without typ, or with typ JWT, is legacy', async () => {
    expect(peekTokenType(await machine.craftedJws({ alg: 'HS256' }, { a: 1 }))).toBe('legacy');
    expect(peekTokenType(legacy.jobToken('job-1', 'PUBLISH'))).toBe('legacy');
    expect(peekTokenType(legacy.cronToken('cron:tick'))).toBe('legacy');
    expect(peekTokenType(userToken({ id: 'user-1' }))).toBe('legacy');
  });

  it('does not verify: a forged signature still peeks as its header says', async () => {
    const forged = await machine.craftedJws(
      { alg: 'none', typ: 'scms-job+jwt' },
      { sub: 'x' },
      { key: 'none' },
    );
    expect(peekTokenType(forged)).toBe('job');
  });

  it('garbage → null, and it never throws', () => {
    for (const value of [
      '',
      'garbage',
      'a.b',
      'a.b.c',
      `${Buffer.from('not json').toString('base64url')}.e30.`,
      `${Buffer.from('"a string"').toString('base64url')}.e30.`,
      `${Buffer.from('{"typ":"something-else+jwt"}').toString('base64url')}.e30.`,
      undefined as unknown as string,
      null as unknown as string,
      42 as unknown as string,
    ]) {
      expect(() => peekTokenType(value)).not.toThrow();
      expect(peekTokenType(value)).toBeNull();
    }
  });
});
