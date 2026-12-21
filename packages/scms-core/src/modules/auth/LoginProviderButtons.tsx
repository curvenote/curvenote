import type { AuthProvider, ClientSideSafeAuthOptions, LoginButton } from './types.js';
import { signIn as orcid } from './orcid/signIn.js';
import { signIn as github } from './github/signIn.js';
import { signIn as google } from './google/signIn.js';
import { signIn as firebase } from './firebase/signIn.js';
import { signIn as email } from './email/signIn.js';
import { signIn as okta } from './okta/signIn.js';
import { signIn as bluesky } from './bluesky/signIn.js';

export type ProviderButtonsProps = {
  /** Auth providers from deployment config (e.g. useDeploymentConfig().authProviders). */
  authProviders: ClientSideSafeAuthOptions[];
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  /** Applied to each provider button (e.g. "w-full" or "w-full h-10"). */
  className?: string;
  /** When set, auth flows redirect back to this URL after sign-in (e.g. form page path). */
  returnTo?: string;
};

type ProviderLoginUIProps = {
  disabled: boolean;
  setSubmitting: (value: boolean) => void;
  className?: string;
  returnTo?: string;
  button?: LoginButton;
};

type SignInProvider = {
  LoginUI: React.ComponentType<ProviderLoginUIProps>;
  label: string;
  Mark: React.ComponentType<{ className?: string }>;
};

const PROVIDER_UIS: Record<AuthProvider, SignInProvider> = {
  orcid,
  github,
  google,
  firebase,
  email,
  okta,
  bluesky,
};

function signInProvider(provider: string): SignInProvider | undefined {
  if (Object.prototype.hasOwnProperty.call(PROVIDER_UIS, provider)) {
    return PROVIDER_UIS[provider as AuthProvider];
  }
  return undefined;
}

/** Every sign-in provider, in the order a design lists them. */
export const SIGN_IN_PROVIDERS: readonly AuthProvider[] = Object.keys(
  PROVIDER_UIS,
) as AuthProvider[];

export function providerLabel(provider: string): string | undefined {
  return signInProvider(provider)?.label;
}

type ProviderMarkProps = { provider: string; className?: string };

export function ProviderMark({ provider, className }: ProviderMarkProps) {
  const Mark = signInProvider(provider)?.Mark;
  if (!Mark) {
    return null;
  }
  return <Mark className={className} />;
}

/**
 * A provider's sign-in, drawn with a design's own `button` when given. `email` draws
 * `email.LoginUI`, which ignores `button`: a design wanting its own email look renders
 * `email.LoginUI` with `fields` itself. Firebase's password form is
 * `firebase.FirebasePasswordLoginUI` when `hasPassword`.
 */
export function ProviderLoginUI({
  provider,
  button,
  disabled,
  setSubmitting,
  className,
  returnTo,
}: ProviderLoginUIProps & { provider: string }) {
  const UI = signInProvider(provider)?.LoginUI;
  if (!UI) {
    return null;
  }
  return (
    <UI
      button={button}
      disabled={disabled}
      setSubmitting={setSubmitting}
      className={className}
      returnTo={returnTo}
    />
  );
}

function ProviderButtons({
  providers,
  submitting,
  setSubmitting,
  className = 'w-full',
  returnTo,
}: {
  providers: ClientSideSafeAuthOptions[];
  submitting: boolean;
  setSubmitting: (value: boolean) => void;
  className?: string;
  returnTo?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {providers.map((p) => {
        const UI = signInProvider(p.provider)?.LoginUI;
        if (!UI) return null;
        return (
          <UI
            key={p.provider}
            disabled={submitting}
            setSubmitting={setSubmitting}
            className={className}
            returnTo={returnTo}
          />
        );
      })}
    </div>
  );
}
/**
 * Renders sign-in buttons for all enabled login providers (with allowLogin=true).
 * Button order follows the order of authProviders from config.
 */
export function LoginProviderButtons({
  authProviders,
  submitting,
  setSubmitting,
  className = 'w-full',
  returnTo,
}: ProviderButtonsProps) {
  return ProviderButtons({
    providers: (authProviders ?? []).filter((p) => p.allowLogin),
    submitting,
    setSubmitting,
    className,
    returnTo,
  });
}

/**
 * Renders sign-up buttons for all enabled signup providers (with provisionNewUser=true).
 * Button order follows the order of authProviders from config.
 */
export function SignupProviderButtons({
  authProviders,
  submitting,
  setSubmitting,
  className = 'w-full',
  returnTo,
}: ProviderButtonsProps) {
  return ProviderButtons({
    providers: (authProviders ?? []).filter((p) => p.provisionNewUser),
    submitting,
    setSubmitting,
    className,
    returnTo,
  });
}
