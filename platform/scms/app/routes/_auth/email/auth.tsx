import type { ActionFunctionArgs } from 'react-router';
import { data, redirect } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import {
  ENTER_CODE,
  requestEmailSignIn,
  safeReturnTo,
  withContext,
  withValidFormData,
} from '@curvenote/scms-server';
import { crossSiteRefusal, finishEmailSignIn, fromAnotherSite } from './finish.server';

export function loader() {
  return redirect('/login');
}

const RequestSchema = zfd.formData({
  intent: zfd.text(z.literal('request')),
  email: zfd.text(z.string().trim().toLowerCase().email('Enter your email address.')),
  returnTo: zfd.text(z.string()).optional(),
});

const CodeSchema = zfd.formData({
  intent: zfd.text(z.literal('code')),
  email: zfd.text(z.string()),
  code: zfd.text(z.string().optional()),
  returnTo: zfd.text(z.string()).optional(),
});

const errorFields = { errorFields: { type: 'general' } };

/**
 * `intent=request`: email a code and link to the address. The answer is the same whether or
 * not the address can sign in.
 * `intent=code`: check the code, and sign in.
 */
export async function action(args: ActionFunctionArgs) {
  const ctx = await withContext(args);
  const options = ctx.$config.auth?.email;
  if (!options?.allowLogin && !options?.adminLogin) {
    return data(
      { error: { type: 'general' as const, message: 'Email sign-in is off.' } },
      { status: 404 },
    );
  }
  if (fromAnotherSite(args.request, ctx.asBaseUrl('/'))) return crossSiteRefusal();

  // The strategy reads the original body, so validate a copy.
  const formData = await args.request.clone().formData();

  if (formData.get('intent') === 'request') {
    return withValidFormData(
      RequestSchema,
      formData,
      async ({ email, returnTo }) => {
        requestEmailSignIn(ctx, email, safeReturnTo(returnTo));
        return { sent: true, email };
      },
      errorFields,
    );
  }

  return withValidFormData(
    CodeSchema,
    formData,
    async ({ code, returnTo }) => {
      if (!code?.trim()) {
        return data({ error: { type: 'general', message: ENTER_CODE } }, { status: 400 });
      }
      return finishEmailSignIn(
        args.request,
        () => ctx.$auth.authenticate('email', args.request),
        safeReturnTo(returnTo),
      );
    },
    errorFields,
  );
}
