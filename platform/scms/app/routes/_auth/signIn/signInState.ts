import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useDeploymentConfig, ui } from '@curvenote/scms-core';
import type {
  ClientSideSafeAuthOptions,
  ClientSigninSignupConfig,
  SignInError,
  SignInState,
} from '@curvenote/scms-core';

type DecidedState = Omit<SignInState, 'error' | 'submitting' | 'setSubmitting'>;

/** Whether Firebase's email and password form is offered: Firebase sign-in is on, and not `passwordLogin: false`. */
function offersPassword(provider: ClientSideSafeAuthOptions | undefined) {
  return (
    provider?.allowLogin === true &&
    (provider as { passwordLogin?: boolean }).passwordLogin !== false
  );
}

export function getSignInState(
  signupConfig: ClientSigninSignupConfig | undefined,
  authProviders: ClientSideSafeAuthOptions[] | undefined,
): DecidedState {
  const providers = (authProviders ?? []).filter((p) => p.allowLogin);
  const mode = signupConfig?.signin?.mode === 'preferred' ? 'preferred' : 'all';
  const wanted = signupConfig?.signin?.preferred;
  const preferred =
    mode === 'preferred' && providers.some((p) => p.provider === wanted) ? wanted : undefined;
  return {
    enabled: !!signupConfig?.signup,
    mode,
    providers,
    preferred,
    hasEmailCode: providers.some((p) => p.provider === 'email'),
    hasPassword: offersPassword(providers.find((p) => p.provider === 'firebase')),
  };
}

/**
 * The error from the last sign-in attempt, sent back as `?error=` (with `provider`, `status` and
 * `message`). It is toasted once, kept for the form to show, and cleared from the URL.
 */
function useSignInError(): SignInError | null {
  const [params, setSearchParams] = useSearchParams();
  const [error, setError] = useState<SignInError | null>(null);

  useEffect(() => {
    const err = params.get('error');
    const provider = params.get('provider');
    const status = params.get('status');
    const message = params.get('message');

    if (err) {
      const title = `Could not sign in${provider ? ` using ${provider}` : ''}`;
      const description =
        status || message ? `${status ? `[${status}] ` : ''}${message || ''}` : undefined;

      ui.toastError(title, { description });
      setError({ title, description });

      // Clear the error from the URL, keeping the rest (such as `redirectTo`).
      const rest = new URLSearchParams(params);
      for (const key of ['error', 'provider', 'status', 'message']) rest.delete(key);
      setSearchParams(rest, { replace: true });
    }
  }, [params, setSearchParams]);

  return error;
}

/** What `/login` works out once for whichever design draws the page. */
export function useSignInState(): SignInState {
  const { signupConfig, authProviders } = useDeploymentConfig();
  const error = useSignInError();
  const [submitting, setSubmitting] = useState(false);
  return {
    ...getSignInState(signupConfig, authProviders),
    error: error ?? undefined,
    submitting,
    setSubmitting,
  };
}
