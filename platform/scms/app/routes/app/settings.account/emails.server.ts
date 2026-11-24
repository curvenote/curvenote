import { data } from 'react-router';
import { zfd } from 'zod-form-data';
import { z } from 'zod';
import {
  addEmailAddress,
  confirmEmailVerificationCode,
  makePrimaryEmailAddress,
  proveWithCode,
  removeEmailAddress,
  sendEmailAddressCode,
  sendProofCode,
  signOutOtherSessions,
  userHasScope,
  withValidFormData,
  type SecureContext,
} from '@curvenote/scms-server';
import { scopes } from '@curvenote/scms-core';

/** The intents of My Account's Email addresses section. */
export const EMAIL_INTENTS = [
  'email-add',
  'verify-email-send',
  'verify-email-confirm',
  'email-make-primary',
  'email-remove',
  'email-prove-send',
  'email-prove',
] as const;

const EmailSchema = zfd.formData({
  intent: zfd.text(z.enum(EMAIL_INTENTS)),
  email: zfd.text(
    z.string().trim().toLowerCase().email('Enter an email address, like name@example.org.'),
  ),
  code: zfd.text(z.string()).optional(),
});

/**
 * Intents that change the account, so need the update scope: adding, removing and choosing the
 * primary address, and confirming one (or sending its code), since a confirmed address signs in.
 * Proving an address already confirmed (`email-prove-send`, `email-prove`) changes nothing on the
 * account, only this session's `emailProvedAt`, so the read scope is enough for it.
 */
const CHANGES_ACCOUNT = new Set([
  'email-add',
  'email-make-primary',
  'email-remove',
  'verify-email-send',
  'verify-email-confirm',
]);

/**
 * Intents that add or confirm an address, or send a code to one. With confirming addresses off
 * (`app.emailVerification.enabled`), My Account only lists addresses: these are refused, and making
 * one primary or removing one still works.
 */
const CONFIRMS = new Set([
  'email-add',
  'verify-email-send',
  'verify-email-confirm',
  'email-prove-send',
  'email-prove',
]);

/** Whether `intent` is refused because confirming addresses is off. */
export function confirmingOff(
  config: { app?: { emailVerification?: { enabled?: boolean } } },
  intent: string,
) {
  return CONFIRMS.has(intent) && !config.app?.emailVerification?.enabled;
}

export const CONFIRMING_OFF = 'Adding and confirming email addresses isn’t turned on.';

/** A refusal; `signInAgain` when the page should offer to sign in again (an old sign-in). */
const failed = (message: string, status = 400, signInAgain?: boolean) =>
  data(
    { error: { type: 'general' as const, message }, ...(signInAgain ? { signInAgain } : {}) },
    { status },
  );

/**
 * The Email addresses section: add an address and send it a code, send a new code, confirm one,
 * make a confirmed one primary, remove one that isn't. Adding needs a fresh proof of an address
 * already confirmed on the account, if there is one (`email-prove-send` and `email-prove`): the
 * loader says which address (`proveWith`), and the page explains before it sends the code. Each acts on the signed-in user only.
 * Any confirmed address signs in by email, so confirming one, or removing a confirmed one,
 * changes how the account signs in: both sign out the user's other sessions.
 */
export async function actionEmails(ctx: SecureContext, request: Request, formData: FormData) {
  return withValidFormData(
    EmailSchema,
    formData,
    async ({ intent, email, code }) => {
      if (
        CHANGES_ACCOUNT.has(intent) &&
        !userHasScope(ctx.user, scopes.app.settings.account.update)
      ) {
        return failed('You can’t change this setting', 403);
      }
      if (confirmingOff(ctx.$config, intent)) return failed(CONFIRMING_OFF, 403);
      switch (intent) {
        case 'email-add': {
          const added = await addEmailAddress(ctx, email);
          if (added.ok) {
            return data({ sent: true, email: added.email, resendAt: added.resendAt });
          }
          if (!('proveWith' in added)) {
            return failed(added.message, 400, 'signInAgain' in added && !!added.signInAgain);
          }
          // Prove an address already on the account first. The page says so, then asks for the
          // code (`email-prove-send`).
          return data({ proveWith: added.proveWith });
        }
        case 'verify-email-send':
        case 'email-prove-send': {
          const sent =
            intent === 'verify-email-send'
              ? await sendEmailAddressCode(ctx, email)
              : await sendProofCode(ctx);
          return sent.ok
            ? data({ sent: true, email: sent.email, resendAt: sent.resendAt })
            : failed(sent.message, 400, 'signInAgain' in sent && !!sent.signInAgain);
        }
        case 'email-prove': {
          const proved = await proveWithCode(ctx, code ?? '');
          return proved.ok
            ? data({ proved: true }, { headers: proved.headers })
            : failed(proved.message);
        }
        case 'verify-email-confirm': {
          const confirmed = await confirmEmailVerificationCode(ctx, email, code ?? '');
          if (!confirmed.ok) return failed(confirmed.message);
          return data(
            { verified: true, email: confirmed.email },
            { headers: await signOutOtherSessions(request, ctx.user.id) },
          );
        }
        case 'email-make-primary': {
          const done = await makePrimaryEmailAddress(ctx, email);
          if (!done.ok) return failed(done.message);
          return data({ ok: true, primary: done.email });
        }
        case 'email-remove': {
          const done = await removeEmailAddress(ctx, email);
          if (!done.ok) return failed(done.message);
          const headers = done.confirmed
            ? await signOutOtherSessions(request, ctx.user.id)
            : undefined;
          return data({ ok: true, removed: done.email }, { headers });
        }
      }
    },
    { errorFields: { type: 'general' } },
  );
}
