import { Form, useFetcher } from 'react-router';
import logo from './okta-logo.svg';
import logoDark from './okta-logo-dark.svg';
import icon from './icon.svg';
import type { LoginButton } from '../types.js';
import { useEffect, useState } from 'react';
import type { OktaProfile } from '@curvenote/remix-auth-okta';
import { ProfileContentLayout } from '../common.js';
import { cn } from '../../../utils/cn.js';
import { Shield } from 'lucide-react';
import { Button } from '../../../components/ui/index.js';
import { Spinner } from '@curvenote/design/spinner';

export function Badge({
  className,
  size,
  showName,
}: {
  className?: string;
  size?: number;
  showName?: boolean;
}) {
  return (
    <div className={cn('flex items-center space-x-2', className)}>
      <img
        className="bg-cover dark:invert"
        src={icon}
        alt="OKTA"
        height={size ?? 20}
        width={size ?? 20}
      />
      {showName && <div>OKTA</div>}
    </div>
  );
}

export function ProfileCardContent({
  profile,
  children,
}: React.PropsWithChildren<{ profile: OktaProfile }>) {
  return (
    <ProfileContentLayout
      content={
        <div className="flex items-center space-x-6 grow">
          <img className="block dark:invert" src={icon} alt="OKTA" width={48} height={48} />
          <div className="flex flex-col">
            <p title="Display name">{profile.name}</p>
            <p title="email" className="flex items-center">
              {profile.email}
              {profile.email_verified && (
                <span className="inline-block ml-[2px]" title="email is verified">
                  <Shield className="w-3 h-3 fill-info-tint stroke-info" />
                </span>
              )}
            </p>
            <p title="UID" className="inline-block pt-1 font-mono text-xs text-muted-foreground">
              {profile.id}
            </p>
          </div>
        </div>
      }
    >
      {children}
    </ProfileContentLayout>
  );
}

export function LoginUI({
  disabled,
  setSubmitting,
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
  const [eagerBusy, setEagerBusy] = useState(false);
  const action =
    returnTo != null ? `/auth/okta?returnTo=${encodeURIComponent(returnTo)}` : '/auth/okta';

  useEffect(() => {
    if (fetcher.state === 'submitting') {
      setSubmitting(true);
    } else setSubmitting(false);
  }, [fetcher.state]);

  const busy = eagerBusy || fetcher.state !== 'idle';
  const isDisabled = busy || !!disabled;

  return (
    <Form
      method="post"
      action={action}
      aria-disabled={disabled}
      onSubmit={() => setEagerBusy(true)}
      className="w-full"
    >
      {DesignButton ? (
        <DesignButton type="submit" busy={busy} disabled={isDisabled} />
      ) : (
        <Button variant="outline" type="submit" disabled={isDisabled} className={className}>
          {busy && <Spinner data-icon="inline-start" />}
          <div>
            <img className="mt-[3px] bg-cover dark:hidden" src={logo} alt="Sign in with OKTA" />
            <img className="hidden bg-contain dark:block" src={logoDark} alt="Sign in with OKTA" />
          </div>
        </Button>
      )}
    </Form>
  );
}
