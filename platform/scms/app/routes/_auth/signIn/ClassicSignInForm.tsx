import {
  useDeploymentConfig,
  LoginProviderButtons,
  ProviderLoginUI,
  firebase,
  ui,
} from '@curvenote/scms-core';
import type { ClientSigninSignupConfig, SignInError, SignInState } from '@curvenote/scms-core';
import { Alert, AlertDescription, AlertTitle } from '@curvenote/design/alert';
import { CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { OrDivider } from '../OrDivider';

function SignInErrorAlert({ error }: { error: SignInError | undefined }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" className="w-full max-w-xs">
      <CircleAlert />
      <AlertTitle>{error.title}</AlertTitle>
      {error.description && <AlertDescription>{error.description}</AlertDescription>}
    </Alert>
  );
}

const LOGIN_PASSWORD_NOTICE = (
  <div>
    If you signed up with email and password at{' '}
    <a href="https://editor.curvenote.com" target="_blank" rel="noreferrer noopener">
      editor.curvenote.com
    </a>{' '}
    you can use those credentials to sign in here.
  </div>
);

function LoginWithPasswordSection({
  disabled,
  setSubmitting,
}: {
  disabled: boolean;
  setSubmitting: (value: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <OrDivider />
      <firebase.FirebasePasswordLoginUI
        disabled={disabled}
        setSubmitting={setSubmitting}
        notice={LOGIN_PASSWORD_NOTICE}
      />
    </div>
  );
}

function AllProviderLoginArea({
  config,
  signIn,
}: {
  config: ClientSigninSignupConfig | undefined;
  signIn: SignInState;
}) {
  const { submitting, setSubmitting } = signIn;
  const [showPasswordLogin, setShowPasswordLogin] = useState(false);

  return (
    <div className="flex flex-col items-center space-y-8 w-full">
      <h2 className="mt-0 text-lg font-light text-center lg:text-xl">
        {config?.signin?.prompt ?? 'Sign in or sign up'}
      </h2>
      <div className="w-full max-w-xs">
        <LoginProviderButtons
          authProviders={signIn.providers}
          submitting={submitting}
          setSubmitting={setSubmitting}
          className="w-full"
        />
      </div>
      {signIn.hasPassword && (
        <div className="space-y-2 w-full max-w-xs">
          {!showPasswordLogin ? (
            <div className="text-sm text-center">
              <ui.Button
                type="button"
                variant="link"
                onClick={() => setShowPasswordLogin(true)}
                className="text-sm"
              >
                {config?.signin?.alternativePrompt ?? 'Sign in with email and password'}
              </ui.Button>
            </div>
          ) : (
            <LoginWithPasswordSection disabled={submitting} setSubmitting={setSubmitting} />
          )}
        </div>
      )}
    </div>
  );
}

function PreferredLoginArea({
  config,
  signIn,
}: {
  config: ClientSigninSignupConfig | undefined;
  signIn: SignInState;
}) {
  const { submitting, setSubmitting } = signIn;
  const [showMoreProviders, setShowMoreProviders] = useState(false);

  const preferredProvider = signIn.preferred;
  if (!preferredProvider) {
    return (
      <div className="w-xs">
        <h2>Configuration Error: Preferred provider not found</h2>
        <p>
          Please contact{' '}
          <a href="mailto:support@curvenote.com" className="text-link underline">
            support@curvenote.com
          </a>
        </p>
      </div>
    );
  }

  const PreferredProviderUI = (
    <ProviderLoginUI
      provider={preferredProvider}
      disabled={submitting}
      setSubmitting={setSubmitting}
      className="w-full"
    />
  );

  const MoreProvidersUI = signIn.providers
    .filter((p) => p.provider !== preferredProvider)
    .map((p) => (
      <div key={p.provider}>
        <ProviderLoginUI
          provider={p.provider}
          disabled={submitting}
          setSubmitting={setSubmitting}
          className="w-full"
        />
      </div>
    ));

  return (
    <div className="flex flex-col space-y-8 w-full">
      <div className="space-y-4">
        <div className="text-lg lg:text-xl">{config?.signin?.prompt ?? 'Sign in'}</div>
        <div>{PreferredProviderUI}</div>
      </div>
      <div className="space-y-2">
        <div className="">
          <ui.Button
            type="button"
            variant="link"
            size="lg"
            onClick={() => setShowMoreProviders(true)}
          >
            {config?.signin?.alternativePrompt ?? 'More sign in options'}
          </ui.Button>
        </div>
        {showMoreProviders && (
          <div className="space-y-8">
            <div className="space-y-2">{MoreProvidersUI}</div>
            {signIn.hasPassword && (
              <LoginWithPasswordSection disabled={submitting} setSubmitting={setSubmitting} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Classic's form: the providers in the configured mode (`preferred`, or every provider that allows
 * sign-in otherwise), the password form, the last error and the sign-up link.
 */
export function ClassicSignInForm({ signIn }: { signIn: SignInState }) {
  const { signupConfig } = useDeploymentConfig();

  if (!signIn.enabled) {
    return <p className="py-8 text-center text-muted-foreground">Signup is currently disabled.</p>;
  }

  return (
    <div className="flex flex-col items-center space-y-4 w-full">
      <SignInErrorAlert error={signIn.error} />
      {signIn.mode === 'preferred' ? (
        <PreferredLoginArea config={signupConfig} signIn={signIn} />
      ) : (
        <AllProviderLoginArea config={signupConfig} signIn={signIn} />
      )}
      <p className="pt-4 text-sm text-center text-muted-foreground">
        Don&apos;t have an account?{' '}
        <Link to="/signup" className="underline hover:text-foreground">
          Sign up
        </Link>
      </p>
    </div>
  );
}
