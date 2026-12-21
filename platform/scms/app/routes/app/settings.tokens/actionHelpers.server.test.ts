/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { CreateUserTokenSchema, DeleteUserTokensSchema } from './actionHelpers.server.js';
import { userTokens } from '@curvenote/scms-core';

const { NAME_MAX } = userTokens;

function form(entries: [string, string][]) {
  const formData = new FormData();
  for (const [key, value] of entries) formData.append(key, value);
  return formData;
}

describe('CreateUserTokenSchema', () => {
  it('takes a trimmed name and a known expiry', () => {
    const parsed = CreateUserTokenSchema.parse(
      form([
        ['formAction', 'create'],
        ['description', '  GitHub Actions '],
        ['expiry', 'NINETY_DAYS'],
      ]),
    );
    expect(parsed).toEqual({ description: 'GitHub Actions', expiry: 'NINETY_DAYS' });
  });

  it('rejects an empty or blank name', () => {
    for (const description of ['', '   ']) {
      const result = CreateUserTokenSchema.safeParse(
        form([
          ['description', description],
          ['expiry', 'NEVER'],
        ]),
      );
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe('Give the token a name.');
    }
  });

  it('caps the name length', () => {
    const ok = CreateUserTokenSchema.safeParse(
      form([
        ['description', 'a'.repeat(NAME_MAX)],
        ['expiry', 'NEVER'],
      ]),
    );
    expect(ok.success).toBe(true);
    const tooLong = CreateUserTokenSchema.safeParse(
      form([
        ['description', 'a'.repeat(NAME_MAX + 1)],
        ['expiry', 'NEVER'],
      ]),
    );
    expect(tooLong.success).toBe(false);
  });

  it('rejects expiries it does not offer', () => {
    for (const expiry of ['FIVE_MINUTES', 'SIXTY_DAYS', '']) {
      const result = CreateUserTokenSchema.safeParse(
        form([
          ['description', 'CI'],
          ['expiry', expiry],
        ]),
      );
      expect(result.success).toBe(false);
    }
  });
});

describe('DeleteUserTokensSchema', () => {
  it('takes one or several token ids', () => {
    expect(DeleteUserTokensSchema.parse(form([['tokenId', 'a']]))).toEqual({ tokenId: ['a'] });
    expect(
      DeleteUserTokensSchema.parse(
        form([
          ['tokenId', 'a'],
          ['tokenId', 'b'],
        ]),
      ),
    ).toEqual({ tokenId: ['a', 'b'] });
  });

  it('needs at least one', () => {
    expect(DeleteUserTokensSchema.safeParse(form([['formAction', 'delete']])).success).toBe(false);
  });
});
