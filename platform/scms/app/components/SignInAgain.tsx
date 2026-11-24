import { Form, useSubmit } from 'react-router';
import { ui } from '@curvenote/scms-core';

/**
 * Says why, and signs out so the user can sign in again: confirming an account's first email
 * address needs a recent sign-in (`signInTooOldForFirstAddress`). Not inside another form.
 */
export function SignInAgain({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 text-sm sm:flex-row sm:justify-between sm:items-center"
    >
      <span>{message}</span>
      <Form method="post" action="/logout" reloadDocument>
        <ui.Button type="submit" size="sm" variant="outline">
          Sign in again
        </ui.Button>
      </Form>
    </div>
  );
}

/** Signs out, for a toast's Sign in again action. */
export function useSignInAgain() {
  const submit = useSubmit();
  return () => submit(null, { method: 'post', action: '/logout' });
}
