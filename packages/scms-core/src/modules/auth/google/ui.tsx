import { useFetcher } from 'react-router';
import logo from './logo.svg';
import type { LoginButton } from '../types.js';
import { useEffect } from 'react';
import { ProfileContentLayout } from '../common.js';
import { Avatar, AvatarFallback, AvatarImage } from '@curvenote/design/avatar';
import type { FirebaseProfile } from '../firebase/types.js';
import { cn } from '../../../utils/cn.js';
import { Shield } from 'lucide-react';
import { Button } from '../../../components/ui/index.js';
import { Spinner } from '@curvenote/design/spinner';
import { ClientOnly } from '../../../components/ClientOnly.js';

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
        className="dark:hidden"
        src={logo}
        alt="Google"
        width={size ?? 20}
        height={size ?? 20}
        title="Google"
      />
      {showName && <div>Google</div>}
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
          <div className="min-w-[48px]">
            <img className="block" src={logo} alt="Google" width={48} height={48} />
          </div>
          <div className="flex flex-col">
            <p title="Display name">{profile.displayName}</p>
            <p title="email" className="flex items-center">
              {profile.email}
              {profile.emailVerified && (
                <span className="inline-block ml-[2px]" title="email is verified">
                  <Shield className="w-3 h-3 fill-info-tint stroke-info" />
                </span>
              )}
            </p>
            <p title="UID" className="inline-block pt-1 font-mono text-xs text-muted-foreground">
              {profile.uid}
            </p>
          </div>
          <ClientOnly
            fallback={<div className="hidden w-16 h-16 md:block rounded-full bg-muted" />}
          >
            {() => (
              <Avatar className="hidden w-16 h-16 md:block">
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
  const action =
    returnTo != null ? `/auth/google?returnTo=${encodeURIComponent(returnTo)}` : '/auth/google';

  useEffect(() => {
    if (fetcher.state !== 'idle') {
      setSubmitting(true);
    } else setSubmitting(false);
  }, [fetcher.state]);

  const busy = fetcher.state !== 'idle';
  const isDisabled = busy || !!disabled;

  return (
    <fetcher.Form method="post" action={action} aria-disabled={disabled} className="w-full">
      {DesignButton ? (
        <DesignButton type="submit" busy={busy} disabled={isDisabled} />
      ) : (
        <Button variant="outline" type="submit" disabled={isDisabled} className={className}>
          {busy && <Spinner data-icon="inline-start" />}
          <div className="flex items-center justify-center space-x-1">
            <img src={logo} alt="Sign in with Google" width={20} height={20} />
            <div>Google</div>
          </div>
        </Button>
      )}
    </fetcher.Form>
  );
}
