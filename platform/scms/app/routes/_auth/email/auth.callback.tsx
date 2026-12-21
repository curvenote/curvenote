import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { checkEmailSignInLink, withContext, withValidFormData } from '@curvenote/scms-server';
import { ui } from '@curvenote/scms-core';
import { crossSiteRefusal, finishEmailSignIn, fromAnotherSite } from './finish.server';
import { Spinner } from '@curvenote/design/spinner';

/**
 * The link in a sign-in email. Opening it only shows a button: mail scanners (Safe Links,
 * Mimecast) open every link in an email, so the sign-in happens on the POST, not the GET.
 */
export async function loader(args: LoaderFunctionArgs) {
  const ctx = await withContext(args);
  const token = new URL(args.request.url).searchParams.get('token') ?? '';
  const link = checkEmailSignInLink(ctx, token);
  return { token, ok: link.ok, reason: link.ok ? undefined : link.reason };
}

const LinkSchema = zfd.formData({
  intent: zfd.text(z.literal('link')),
  token: zfd.text(z.string()),
});

export async function action(args: ActionFunctionArgs) {
  const ctx = await withContext(args);
  if (fromAnotherSite(args.request, ctx.asBaseUrl('/'))) return crossSiteRefusal();
  // The strategy reads the original body, so validate a copy.
  const form = await args.request.clone().formData();
  return withValidFormData(
    LinkSchema,
    form,
    async ({ token }) => {
      const link = checkEmailSignInLink(ctx, token);
      return finishEmailSignIn(
        args.request,
        () => ctx.$auth.authenticate('email', args.request),
        link.ok ? link.returnTo : undefined,
      );
    },
    { errorFields: { type: 'general' } },
  );
}

export default function EmailSignInLink() {
  const { token, ok, reason } = useLoaderData<typeof loader>();
  const result = useActionData<{ error?: { message: string } }>();
  const navigation = useNavigation();
  const problem =
    result?.error?.message ??
    (ok
      ? undefined
      : reason === 'expired'
        ? 'This sign-in link has expired.'
        : 'This sign-in link isn’t valid.');

  return (
    <div className="flex justify-center px-4 py-32">
      <ui.Card className="w-full max-w-sm">
        <ui.CardHeader>
          <ui.CardTitle>Sign in</ui.CardTitle>
        </ui.CardHeader>
        <ui.CardContent>
          {problem ? (
            <div className="space-y-4">
              <p>{problem}</p>
              <Link to="/login" className="underline">
                Ask for a new code
              </Link>
            </div>
          ) : (
            <Form method="post" className="space-y-4">
              <p>Sign in with the link from your email.</p>
              <input type="hidden" name="intent" value="link" />
              <input type="hidden" name="token" value={token} />
              <ui.Button type="submit" className="w-full" disabled={navigation.state !== 'idle'}>
                {navigation.state !== 'idle' && <Spinner data-icon="inline-start" />}
                Sign in
              </ui.Button>
            </Form>
          )}
        </ui.CardContent>
      </ui.Card>
    </div>
  );
}
