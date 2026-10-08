// eslint-disable-next-line import/no-extraneous-dependencies
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Context } from '@curvenote/scms-core';
import { fakeFetch } from '../backend/doi/testing.js';
import { getExtensionAdminActionHandlers } from './actionHandlers.server.js';
import { DOI_SERVICE_TEST_INTENT } from './doiServiceAdmin.js';

const ctx = (doiService: unknown) =>
  ({
    $config: {
      api: { url: 'https://scms.example.com/v1' },
      app: { extensions: { sites: { doiService } } },
    },
  }) as unknown as Context;
const configured = ctx({ url: 'https://doi.example.com', token: 'tok' });

function testConnection(context: Context) {
  const handler = getExtensionAdminActionHandlers().find((h) => h.name === DOI_SERVICE_TEST_INTENT);
  return handler!.handler(context, new FormData());
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('DOI service test connection', () => {
  it('answers success with the origin DOIs are added under', async () => {
    vi.stubGlobal('fetch', fakeFetch({ status: 200, body: '{"items":[]}' }));
    expect(await testConnection(configured)).toEqual({
      success: true,
      origin: 'scms.example.com',
    });
  });

  it('answers the reason the service gave', async () => {
    vi.stubGlobal('fetch', fakeFetch({ status: 401, body: 'nope' }));
    expect(await testConnection(configured)).toEqual({
      error: { type: 'general', message: 'DOI service refused the token (401)' },
    });
  });

  it('names the missing config fields without calling the service', async () => {
    const fetch = fakeFetch();
    vi.stubGlobal('fetch', fetch);
    expect(await testConnection(ctx({ url: 'https://doi.example.com' }))).toEqual({
      error: {
        type: 'general',
        message: 'DOI service config is missing or invalid: app.extensions.sites.doiService.token',
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
