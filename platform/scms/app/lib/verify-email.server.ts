import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import type { Context } from '@curvenote/scms-server';
import {
  confirmEmailVerificationCode,
  sendEmailVerificationCode,
  signOutOtherSessions,
  withValidFormData,
} from '@curvenote/scms-server';

const VerifyEmailSchema = zfd.formData({
  intent: zfd.text(z.enum(['verify-email-send', 'verify-email-confirm'])),
  email: zfd.text(z.string().trim().toLowerCase().email('Enter your email address.')),
  code: zfd.text(z.string().optional()),
});

/** A refusal; `signInAgain` when the page should offer to sign in again (an old sign-in). */
const failed = (message: string, signInAgain?: boolean) =>
  data(
    { error: { type: 'general' as const, message }, ...(signInAgain ? { signInAgain } : {}) },
    { status: 400 },
  );

/**
 * Answers `intent=verify-email-send` and `intent=verify-email-confirm` from `VerifyEmailForm`.
 * A verified address can sign in by email, so confirming one signs out the user's other sessions
 * and keeps this one, as turning on email sign-in in Settings does.
 */
export async function verifyEmailAction(ctx: Context, request: Request, formData: FormData) {
  return withValidFormData(
    VerifyEmailSchema,
    formData,
    async ({ intent, email, code }) => {
      if (intent === 'verify-email-send') {
        const sent = await sendEmailVerificationCode(ctx, email);
        return sent.ok
          ? data({ sent: true, email: sent.email, resendAt: sent.resendAt })
          : failed(sent.message, 'signInAgain' in sent && !!sent.signInAgain);
      }
      const confirmed = await confirmEmailVerificationCode(ctx, email, code ?? '');
      if (!confirmed.ok) return failed(confirmed.message);
      return data(
        { verified: true, email: confirmed.email },
        { headers: await signOutOtherSessions(request, ctx.user!.id) },
      );
    },
    { errorFields: { type: 'general' } },
  );
}
