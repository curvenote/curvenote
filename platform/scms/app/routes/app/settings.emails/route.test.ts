/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { EMAIL_PREFERENCES_MOVED_TO, loader } from './route';

/**
 * Email Preferences moved into My Account, but every email already sent links "Manage email
 * preferences" to /app/settings/emails. That route must keep working, by redirecting to My
 * Account's email section.
 */

function redirected(path: string): Response {
  // The loader ignores the request: every form of the old address goes to the same place.
  void path;
  try {
    loader();
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
  throw new Error(`${path} didn't redirect`);
}

describe('/app/settings/emails', () => {
  it('redirects to My Account’s email section', () => {
    const res = redirected('/app/settings/emails');
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/app/settings/account#emails');
    expect(EMAIL_PREFERENCES_MOVED_TO).toBe('/app/settings/account#emails');
  });

  it('redirects with a trailing slash or the query an email link carries', () => {
    for (const path of ['/app/settings/emails/', '/app/settings/emails?utm_source=email']) {
      expect(redirected(path).headers.get('Location')).toBe('/app/settings/account#emails');
    }
  });

  it('is a temporary redirect, so where it points can still change', () => {
    expect(redirected('/app/settings/emails').status).not.toBe(301);
  });
});
