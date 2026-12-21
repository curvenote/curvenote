import { useFetcher, useSearchParams } from 'react-router';
import logo from './logo.svg';
import {
  auth as clientAuth,
  initializeFirebase,
} from '../../../modules/database/firebase/firebase.client.js';
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { useEffect, useState } from 'react';
import { useDeploymentConfig } from '../../../providers/DeploymentProvider.js';
import { TextField } from '../../../components/ui/text-field.js';
import type { FirebaseError } from 'firebase-admin/app';
import { ProfileContentLayout } from '../common.js';
import type { FirebaseProfile } from './types.js';
import type { LoginButton } from '../types.js';
import { Mail, Shield } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@curvenote/design/avatar';
import { Button } from '../../../components/ui/index.js';
import { Spinner } from '@curvenote/design/spinner';
import { SimpleAlert } from '../../../components/ui/SimpleAlert.js';
import { ClientOnly } from '../../../components/ClientOnly.js';

export function FirebaseEmailBadge({ size, showName }: { size?: number; showName?: boolean }) {
  return (
    <div className="flex items-center space-x-2">
      <Mail size={size ?? 20} />
      {showName && <div>Email and password</div>}
    </div>
  );
}

export function ProfileCardContent({
  profile,
  children,
}: React.PropsWithChildren<{ profile: FirebaseProfile }>) {
  return (
    <ProfileContentLayout
      content={
        <div className="flex items-center space-x-6 grow">
          <div className="flex items-center space-x-2">
            <img src={logo} alt="Google" width={48} height={48} />
          </div>
          <div className="flex flex-col">
            <h2>Email and password</h2>
            <div title="Display Name">{profile.displayName}</div>
            <div title="email">
              {profile.email}
              {profile.emailVerified && <Shield />}
            </div>
            <div title="UID" className="inline-block pt-1 font-mono text-xs text-muted-foreground">
              {profile.uid}
            </div>
          </div>
          <ClientOnly fallback={<div className="w-16 h-16 rounded-full bg-muted" />}>
            {() => (
              <Avatar className="w-16 h-16">
                <AvatarImage src={profile.photoURL} alt={profile.displayName} />
                <AvatarFallback>{profile.displayName[0]}</AvatarFallback>
              </Avatar>
            )}
          </ClientOnly>
        </div>
      }
    >
      {children}
    </ProfileContentLayout>
  );
}

export function FirebaseGoogleLoginUI({
  disabled,
  setSubmitting: setSubmitting,
  className,
  returnTo,
  button: DesignButton,
}: {
  disabled: boolean;
  setSubmitting: (flag: boolean) => void;
  className?: string;
  returnTo?: string;
  /** A design's own button, drawn in place of the default one. */
  button?: LoginButton;
}) {
  const fetcher = useFetcher();
  const [iAmSubmitting, setIAmSubmitting] = useState(false);
  const firebaseAction =
    returnTo != null ? `/auth/firebase?returnTo=${encodeURIComponent(returnTo)}` : '/auth/firebase';
  // With the Auth emulator (development only), sign in by redirect: the emulator's popup needs a
  // window that opens popups, which embedded browsers like an IDE's preview don't have.
  const { fbClientConfig, fbAuthEmulatorUrl } = useDeploymentConfig();
  const useRedirect = !!fbAuthEmulatorUrl;

  useEffect(() => {
    if (!useRedirect || !fbClientConfig) return;
    // Back from the emulator: this effect runs before the root's, so make sure Firebase is set up.
    const { auth } = initializeFirebase(JSON.parse(fbClientConfig), fbAuthEmulatorUrl);
    getRedirectResult(auth)
      .then(async (credential) => {
        if (!credential) return;
        setSubmitting?.(true);
        setIAmSubmitting(true);
        const idToken = await credential.user.getIdToken();
        fetcher.submit({ idToken }, { method: 'POST', action: firebaseAction });
      })
      .catch((error) => console.error(error));
  }, []);

  async function handleGoogleSignin() {
    setSubmitting?.(true);
    setIAmSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      if (useRedirect) {
        await signInWithRedirect(clientAuth, provider);
        return;
      }
      const credential = await signInWithPopup(clientAuth, provider);
      const idToken = await credential.user.getIdToken();
      fetcher.submit({ idToken }, { method: 'POST', action: firebaseAction });
    } catch (error: any) {
      console.error(error);
      // The popup was closed or failed: let the other ways in be used again.
      setSubmitting?.(false);
      setIAmSubmitting?.(false);
    }
  }

  const busy = iAmSubmitting || fetcher.state !== 'idle';
  const isDisabled = busy || !!disabled;
  // Tell the page, so the other ways in wait while this one signs in.
  useEffect(() => setSubmitting(busy), [busy, setSubmitting]);

  return (
    <div className="flex justify-center w-full">
      {DesignButton ? (
        <DesignButton
          type="button"
          onClick={handleGoogleSignin}
          busy={busy}
          disabled={isDisabled}
        />
      ) : (
        <Button
          variant="outline"
          onClick={handleGoogleSignin}
          disabled={isDisabled}
          className={className}
        >
          {busy && <Spinner data-icon="inline-start" />}
          <div className="flex items-center justify-center space-x-1">
            <img src={logo} alt="Sign in with Google" width={20} height={20} />
            <div>Google</div>
          </div>
        </Button>
      )}
    </div>
  );
}

/** What a design's own email and password fields are given (`FirebasePasswordLoginUI`'s `fields`). */
export type PasswordFieldsProps = {
  /** The fields and the button can't be used: signing in, or the page turned them off. */
  disabled: boolean;
  /** Signing in with this form. */
  busy: boolean;
  errors: { email?: string; password?: string; other?: string } | null;
};

export function FirebasePasswordLoginUI({
  disabled,
  setSubmitting,
  label,
  notice,
  fields: DesignFields,
}: {
  disabled?: boolean;
  label?: string;
  notice?: React.ReactNode;
  setSubmitting: (flag: boolean) => void;
  /**
   * A design's own fields and submit button, drawn inside the form in place of the default ones.
   * The inputs must be named `email` and `password`. `label` and `notice` are not drawn then.
   */
  fields?: React.ComponentType<PasswordFieldsProps>;
}) {
  const fetcher = useFetcher();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirectTo') || '/app';
  const [iAmSubmitting, setIAmSubmitting] = useState(false);
  const [clientSideError, setClientSideError] = useState<{
    email?: string;
    password?: string;
    other?: string;
  } | null>(null);

  async function handleUserPassSubmit(e: React.FormEvent<HTMLFormElement>) {
    setIAmSubmitting(true);

    e.preventDefault();
    // Read the fields now, while the form is still there; the check below runs a tick later.
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email') ?? '');
    const password = String(data.get('password') ?? '');

    setTimeout(async () => {
      let error = null;
      if (!email || email.length === 0) {
        error = { email: 'please provide an email' };
      }
      if (!password || password.length === 0) {
        error = { ...error, password: 'please provide a password' };
      }

      if (error) {
        setClientSideError(error);
        setIAmSubmitting(false);
        return;
      }

      setClientSideError(null);

      try {
        const credential = await signInWithEmailAndPassword(clientAuth, email, password);
        const idToken = await credential.user.getIdToken();

        // Trigger a POST request to submit the token to the server
        fetcher.submit({ idToken }, { method: 'POST', action: '/auth/firebase' });
      } catch (err: any) {
        const fbError = err as FirebaseError;
        console.error(fbError);
        switch (err.code) {
          case 'auth/invalid-email':
            setClientSideError({ email: 'Invalid email' });
            break;
          case 'auth/user-not-found':
            setClientSideError({ email: 'User not found' });
            break;
          case 'auth/wrong-password':
            setClientSideError({ password: 'Incorrect password' });
            break;
          default:
            setClientSideError({ other: err.message ?? 'Unknown error' });
        }
        setIAmSubmitting(false);
      }
    }, 10);
  }

  const busy = iAmSubmitting || fetcher.state !== 'idle';
  const isDisabled = busy || !!disabled;
  useEffect(() => setSubmitting(busy), [busy, setSubmitting]);

  if (DesignFields) {
    return (
      <div className="flex justify-center w-full">
        <fetcher.Form
          method="post"
          className="w-full space-y-2"
          noValidate
          onSubmit={handleUserPassSubmit}
        >
          <DesignFields disabled={isDisabled} busy={busy} errors={clientSideError} />
        </fetcher.Form>
      </div>
    );
  }

  return (
    <div className="flex justify-center w-full">
      <fetcher.Form
        method="post"
        className="w-full space-y-2"
        noValidate
        onSubmit={handleUserPassSubmit}
      >
        {notice && (
          <SimpleAlert type="info" size="compact" message={notice} className="max-w-xs mb-4" />
        )}
        <TextField
          id="email"
          label="Email address"
          required
          name="email"
          type="email"
          placeholder="name@domain.com"
          disabled={isDisabled}
          error={clientSideError?.email} // ?? actionData?.errors?.email}
          aria-invalid={!!clientSideError?.email} //actionData?.errors?.email ? true : undefined}
          aria-describedby="email-error"
        />
        <TextField
          id="password"
          label="Password"
          required
          name="password"
          type="password"
          disabled={isDisabled}
          placeholder="password"
          error={clientSideError?.password} // ?? actionData?.errors?.password}
          aria-invalid={!!clientSideError?.password} //actionData?.errors?.password ? true : undefined}
          aria-describedby="password-error"
        />
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <div className="py-4 space-y-4">
          <Button type="submit" className="w-full" disabled={isDisabled}>
            {busy && <Spinner data-icon="inline-start" />}
            {label ?? 'Sign In'}
          </Button>
          {clientSideError?.other && (
            <span className="text-xs text-destructive">{clientSideError.other}</span>
          )}
          <div className="flex items-center justify-between">
            <a
              href="https://curvenote.com/sso/reset"
              className="block text-sm tracking-wide underline text-muted-foreground"
              target="_blank"
              rel="noreferrer noopener"
            >
              Reset password
            </a>
          </div>
        </div>
      </fetcher.Form>
    </div>
  );
}
