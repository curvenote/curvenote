// eslint-disable-next-line import/no-extraneous-dependencies
import { test as base } from '@playwright/test';
import { intentFromBody, logRouteRequest } from '../route-coverage/route-log';

/**
 * Playwright's `test`, with each page's requests to the SCMS noted for route coverage (see
 * tests/route-coverage/route-log.ts). Only documents and fetches count: Vite's module and asset requests
 * aren't routes. UI tests import `test` and `expect` from here, not from '@playwright/test'.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    // The dev server's DevBar floats over the bottom of every page, where it can cover the
    // button a test clicks: hide it as its Hide button does.
    await context.addInitScript(() => {
      try {
        window.localStorage.setItem('scms-dev-bar:hidden', '1');
      } catch {
        // No storage: the bar shows, as it would anyway.
      }
    });
    context.on('request', (request) => {
      if (!baseURL || !request.url().startsWith(baseURL)) return;
      if (!['document', 'fetch', 'xhr'].includes(request.resourceType())) return;
      logRouteRequest({
        source: 'ui',
        method: request.method(),
        url: request.url(),
        intent: intentFromBody(request.postData() ?? undefined, request.headers()['content-type']),
      });
    });
    await use(context);
  },
});

// eslint-disable-next-line import/no-extraneous-dependencies
export { expect, type Page } from '@playwright/test';
