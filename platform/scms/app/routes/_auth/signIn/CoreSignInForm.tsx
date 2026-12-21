import { useState } from 'react';
import { Button } from '@curvenote/design/button';
import { Spinner } from '@curvenote/design/spinner';
import {
  cn,
  email,
  ExternalLink,
  firebase,
  ProviderLoginUI,
  ProviderMark,
  providerLabel,
  SIGN_IN_PROVIDERS,
} from '@curvenote/scms-core';
import type {
  AuthProvider,
  LoginButton,
  LoginButtonProps,
  SignInError,
  SignInState,
} from '@curvenote/scms-core';
import { CurvenoteText } from '@curvenote/icons';
import { CORE } from './coreParts';

function coreProviders({
  providers,
  hasEmailCode,
  hasPassword,
  preferred,
}: SignInState): AuthProvider[] {
  const on = new Set<string>(providers.map((p) => p.provider));
  const list = SIGN_IN_PROVIDERS.filter((p) =>
    p === 'email' ? hasEmailCode || hasPassword : on.has(p),
  );
  const first = SIGN_IN_PROVIDERS.find((p) => p === preferred);
  if (first) {
    return [first, ...list.filter((p) => p !== first)];
  }
  return list;
}

const CONTINUE = cn(
  'gap-2.5 w-full h-11 text-[14px] font-medium rounded-none',
  CORE.line,
  CORE.card,
);
const SUBMIT = cn('px-4 h-10 text-[13px] font-medium rounded-none', CORE.strong, CORE.card);

function ContinueButton({
  provider,
  type,
  onClick,
  busy,
  disabled,
}: LoginButtonProps & { provider: string }) {
  return (
    <Button
      variant="outline"
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={CONTINUE}
    >
      {busy ? (
        <Spinner tone="current" aria-hidden />
      ) : (
        <ProviderMark provider={provider} className="size-4 shrink-0" />
      )}
      Continue with {providerLabel(provider)}
    </Button>
  );
}

function continueButton(provider: string): LoginButton {
  const ProviderButton = (props: LoginButtonProps) => (
    <ContinueButton provider={provider} {...props} />
  );
  ProviderButton.displayName = `Continue with ${providerLabel(provider)}`;
  return ProviderButton;
}

/** A `LoginButton` for each provider, made once so React keeps the same component between renders. */
const BUTTONS = new Map(SIGN_IN_PROVIDERS.map((p) => [p, continueButton(p)]));

const CODE_DIALOG: email.CodeDialogLook = {
  brand: <CurvenoteText size={20} fill="currentColor" className="inline-block shrink-0" />,
  className: CORE.dialog,
};

const INPUT = cn(
  'flex-1 px-3 py-0 min-w-0 h-10 text-[14px] border outline-none focus:border-current disabled:opacity-50',
);
const FIELD_ERROR = cn('mt-1.5 text-[12px] text-[#b42318] dark:text-[#f2a7a3]');

function EmailCodeFields({ disabled, busy, error }: email.EmailFieldsProps) {
  return (
    <div>
      <div className="flex gap-2">
        <input
          id="email-sign-in-address"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.org"
          aria-label="Email"
          required
          autoFocus
          disabled={disabled}
          className={cn(INPUT, CORE.line, CORE.field)}
        />
        <Button
          variant="outline"
          type="submit"
          disabled={disabled}
          className={cn('shrink-0', SUBMIT)}
        >
          {busy ? <Spinner tone="current" aria-label="Sending code" /> : 'Send code'}
        </Button>
      </div>
      {error && <div className={FIELD_ERROR}>{error}</div>}
    </div>
  );
}

function PasswordFields({ disabled, busy, errors }: firebase.PasswordFieldsProps) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.org"
          aria-label="Email"
          aria-invalid={!!errors?.email}
          disabled={disabled}
          className={cn(INPUT, 'w-full', CORE.line, CORE.field)}
        />
        {errors?.email && <div className={FIELD_ERROR}>{errors.email}</div>}
      </div>
      <div>
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="Password"
          aria-label="Password"
          aria-invalid={!!errors?.password}
          disabled={disabled}
          className={cn(INPUT, 'w-full', CORE.line, CORE.field)}
        />
        {errors?.password && <div className={FIELD_ERROR}>{errors.password}</div>}
      </div>
      <Button variant="outline" type="submit" disabled={disabled} className={SUBMIT}>
        {busy ? <Spinner tone="current" aria-label="Signing in" /> : 'Sign in'}
      </Button>
      {errors?.other && <div className={FIELD_ERROR}>{errors.other}</div>}
      <ExternalLink
        href="https://curvenote.com/sso/reset"
        className={cn('self-start text-[12px] underline-offset-[3px]', CORE.muted)}
      >
        Reset password
      </ExternalLink>
    </div>
  );
}

function ErrorNote({ error }: { error: SignInError }) {
  return (
    <div
      role="alert"
      className="px-3 py-2.5 text-[13px] leading-snug text-[#a3261f] bg-[#fdf4f4] border border-[#f0c4c4] dark:text-[#f2a7a3] dark:bg-[#221416] dark:border-[#5a2a2a]"
    >
      <div className="font-medium">{error.title}</div>
      {error.description && <div className="mt-0.5">{error.description}</div>}
    </div>
  );
}

/**
 * Core's form: a "Continue with …" button for each way in, the email forms behind
 * "Continue with email", and the last error above them. The providers' own LoginUIs keep the
 * sign-in logic; this only draws their buttons.
 */
export function CoreSignInForm({ signIn }: { signIn: SignInState }) {
  const { submitting, setSubmitting, hasEmailCode, hasPassword } = signIn;
  const [emailOpen, setEmailOpen] = useState(false);

  if (!signIn.enabled) {
    return (
      <div className={cn('text-center text-[14px]', CORE.muted)}>Signup is currently disabled.</div>
    );
  }

  const ui = { disabled: submitting, setSubmitting };

  return (
    <div className="flex flex-col gap-2.5 w-full">
      {signIn.error && <ErrorNote error={signIn.error} />}
      {coreProviders(signIn).map((provider) => {
        if (provider !== 'email') {
          return (
            <ProviderLoginUI
              key={provider}
              provider={provider}
              button={BUTTONS.get(provider)}
              {...ui}
            />
          );
        }
        if (!emailOpen) {
          return (
            <ContinueButton
              key={provider}
              provider={provider}
              type="button"
              onClick={() => setEmailOpen(true)}
              busy={false}
              disabled={submitting}
            />
          );
        }
        return (
          <div key={provider} className="flex flex-col gap-3">
            {hasEmailCode && (
              <email.LoginUI {...ui} fields={EmailCodeFields} codeDialog={CODE_DIALOG} />
            )}
            {hasEmailCode && hasPassword && (
              <div className={cn('flex gap-3 items-center text-[12px]', CORE.muted)}>
                <span className={cn('flex-1 h-px border-t', CORE.line)} />
                or with a password
                <span className={cn('flex-1 h-px border-t', CORE.line)} />
              </div>
            )}
            {hasPassword && <firebase.FirebasePasswordLoginUI {...ui} fields={PasswordFields} />}
          </div>
        );
      })}
    </div>
  );
}
