import { data, redirect } from 'react-router';
import { safeReturnTo, sessionStorageFactory, withSessionVersion } from '@curvenote/scms-server';
import type { AuthenticatedUserWithProviderCookie } from '@curvenote/scms-server';

/**
 * A sign-in POST that came from another site, which is refused: otherwise a page elsewhere could
 * post its own valid code and sign the visitor's browser in to the attacker's account (login
 * CSRF). The browser says so in `Sec-Fetch-Site`, and `Origin` names the page's site.
 */
export function fromAnotherSite(request: Request, baseUrl: string) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return true;
  const origin = request.headers.get('origin');
  return !!origin && origin !== new URL(baseUrl).origin;
}

export const crossSiteRefusal = () =>
  data(
    {
      error: {
        type: 'general' as const,
        message: 'Sign in from this site’s own sign-in page.',
      },
    },
    { status: 403 },
  );

/**
 * The end of an email sign-in, by code or by link: start the session and go to `returnTo`, or
 * to wherever the account's signup state says. A refused or wrong code comes back as a general
 * error for the form to show.
 *
 * It returns its redirect rather than throwing it, so it can run inside `withValidFormData`.
 */
export async function finishEmailSignIn(
  request: Request,
  authenticate: () => Promise<AuthenticatedUserWithProviderCookie>,
  returnTo?: string | null,
) {
  let result: AuthenticatedUserWithProviderCookie;
  try {
    result = await authenticate();
  } catch (error: any) {
    if (error instanceof Response) throw error;
    if (error?.name !== 'EmailSignInError') {
      // Anything else is ours, not the person's: log it, and don't show its text.
      console.error('[email sign-in] could not sign in', error);
      return data(
        {
          error: {
            type: 'general' as const,
            message: 'Something went wrong signing you in. Please try again.',
          },
        },
        { status: 500 },
      );
    }
    return data(
      { error: { type: 'general' as const, message: error.message as string } },
      { status: 400 },
    );
  }

  const sessionStorage = await sessionStorageFactory();
  const session = await sessionStorage.getSession(request.headers.get('Cookie'));
  const { providerSetCookie, ...user } = result;
  session.set('user', await withSessionVersion(user));
  session.set('emailProvedAt', new Date().toISOString());
  const target = safeReturnTo(returnTo) ?? safeReturnTo(session.get('returnTo'));
  session.unset('returnTo');

  const headers = new Headers();
  headers.append('Set-Cookie', providerSetCookie);
  headers.append('Set-Cookie', await sessionStorage.commitSession(session));
  if (target) return redirect(target, { headers });
  if (user.ready_for_approval) return redirect('/awaiting-approval', { headers });
  if (user.pending) return redirect('/new-account/pending', { headers });
  return redirect('/app', { headers });
}
