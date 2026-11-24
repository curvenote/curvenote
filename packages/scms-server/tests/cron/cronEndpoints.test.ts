/* eslint-disable import/no-extraneous-dependencies */
/**
 * The registered cron endpoints. Core registers the three
 * `CronEndpointScopes`; an extension registers its own with `getCronEndpoints`, which means its
 * route verifies with `verifyCronRequest`. Under `cron: scoped` a cron token is minted only for a
 * registered endpoint, and a row naming another is refused when it is saved.
 */
import { describe, expect, test } from 'vitest';
import type { ServerExtension } from '@curvenote/scms-core';
import { CronEndpointScopes } from '@curvenote/scms-core';
import {
  CORE_CRON_ENDPOINTS,
  getCronEndpoints,
  parseCronEndpointScope,
} from '../../src/backend/cron/endpoints.js';

function extension(id: string, endpoints?: string[]): ServerExtension {
  return {
    id,
    name: id,
    description: id,
    ...(endpoints ? { getCronEndpoints: () => endpoints } : {}),
  } as ServerExtension;
}

describe('cron endpoints', () => {
  test('core endpoints are the three CronEndpointScopes', () => {
    expect([...CORE_CRON_ENDPOINTS].sort()).toEqual(Object.values(CronEndpointScopes).sort());
    expect(CORE_CRON_ENDPOINTS).toHaveLength(3);
    expect([...getCronEndpoints([])].sort()).toEqual(Object.values(CronEndpointScopes).sort());
  });

  test('extension endpoints are added', () => {
    const endpoints = getCronEndpoints([
      extension('test-ext', ['POST:/v1/hooks/test-ext/sweep', 'GET:/v1/hooks/test-ext/refresh']),
      extension('no-cron'),
    ]);
    expect(endpoints.has('POST:/v1/hooks/test-ext/sweep')).toBe(true);
    expect(endpoints.has('GET:/v1/hooks/test-ext/refresh')).toBe(true);
    expect(endpoints.has(CronEndpointScopes.LOOPBACK)).toBe(true);
    expect(endpoints.size).toBe(5);
  });

  test('a malformed extension scope throws naming the extension', () => {
    expect(() => getCronEndpoints([extension('test-ext', ['/v1/hooks/no-method'])])).toThrow(
      /test-ext/,
    );
    expect(() => getCronEndpoints([extension('test-ext', ['POST:/v1/hooks/x?y=1'])])).toThrow(
      /test-ext/,
    );
  });

  test.each([
    ['POST:/v1/loopback', { method: 'POST', path: '/v1/loopback' }],
    ['GET:/v1/hooks/test-ext/refresh', { method: 'GET', path: '/v1/hooks/test-ext/refresh' }],
    ['POST:/v1/jobs/push-to-drain', { method: 'POST', path: '/v1/jobs/push-to-drain' }],
    ['POST/v1/loopback', null], // no colon
    ['POST:v1/loopback', null], // path does not start with /
    ['POST:/v1/loopback?x=1', null], // query
    ['POST:/v1//loopback', null], // empty segment
    ['POST:/v1/loopback/', null], // empty last segment
    ['POST:/', null], // empty segment
    ['POST:/v1/./loopback', null], // .
    ['POST:/v1/../loopback', null], // ..
    [':/v1/loopback', null], // no method
    ['post:/v1/loopback', null], // methods are upper case, as cronEndpointScope writes them
    ['', null],
  ])('parseCronEndpointScope(%j)', (scope, expected) => {
    expect(parseCronEndpointScope(scope)).toEqual(expected);
  });
});
