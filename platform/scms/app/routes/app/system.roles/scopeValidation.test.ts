// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { SCOPE_ALIASES } from '@curvenote/scms-core';
import { parseScopes, workerScopesResponse } from './scopeValidation';

describe('parseScopes', () => {
  test('splits on commas and new lines, trims and drops empty entries', () => {
    expect(parseScopes(' work:list,\n app:works:feature ,,\n')).toEqual([
      'work:list',
      'app:works:feature',
    ]);
    expect(parseScopes(undefined)).toEqual([]);
    expect(parseScopes('')).toEqual([]);
  });

  test('a role saved with a legacy alias name stores the canonical name, once', () => {
    const entries = Object.entries(SCOPE_ALIASES);
    expect(entries.length).toBeGreaterThan(0);
    for (const [legacy, canonical] of entries) {
      expect(parseScopes(`work:list, ${legacy}`)).toEqual(['work:list', canonical]);
      expect(parseScopes(`${legacy}\n${canonical}`)).toEqual([canonical]);
    }
  });
});

describe('parseScopes then workerScopesResponse, as the role save actions run them', () => {
  test('legacy names are stored canonical and job:create:cli-check is accepted', () => {
    for (const [legacy, canonical] of Object.entries(SCOPE_ALIASES)) {
      const parsed = parseScopes(`${legacy}, job:create:cli-check`);
      expect(parsed).toEqual([canonical, 'job:create:cli-check']);
      expect(workerScopesResponse(parsed, 'Custom roles')).toBeNull();
      expect(workerScopesResponse(parsed, 'System roles')).toBeNull();
    }
  });

  test('a worker-only scope beside a legacy name is still refused, naming only the worker scope', () => {
    for (const [legacy] of Object.entries(SCOPE_ALIASES)) {
      const parsed = parseScopes(`${legacy}, job:update, machine:uploads:stage`);
      const response = workerScopesResponse(parsed, 'System roles') as unknown as {
        data: { error: { message: string } };
        init: { status: number } | null;
      };
      expect(response).not.toBeNull();
      expect(response.init?.status).toBe(400);
      expect(response.data.error.message).toBe(
        'System roles cannot include worker-only scopes: job:update, machine:uploads:stage',
      );
    }
  });
});
