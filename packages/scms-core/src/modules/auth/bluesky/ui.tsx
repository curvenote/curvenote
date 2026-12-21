import { useFetcher } from 'react-router';
import type { LoginButton } from '../types.js';
import { useEffect } from 'react';
import { ProfileContentLayout } from '../common.js';
import type { BlueskyProfile } from './types.js';
import { Button } from '../../../components/ui/index.js';
import { Spinner } from '@curvenote/design/spinner';
import logo from './logo.svg';

export function Badge({
  className,
  size = 20,
  showName,
}: {
  className?: string;
  size?: number;
  showName?: boolean;
}) {
  return (
    <div
      className={className}
      style={{ fontSize: size, fontWeight: 600, color: 'var(--bluesky-blue, #0085ff)' }}
    >
      <div className="flex gap-2 items-center">
        <img src={logo} alt="" width={size} height={size} className="shrink-0" aria-hidden />
        {showName && <span>Bluesky</span>}
      </div>
    </div>
  );
}

export function ProfileCardContent({
  profile,
  children,
}: React.PropsWithChildren<{ profile: BlueskyProfile }>) {
  return (
    <ProfileContentLayout
      content={
        <div className="flex items-center space-x-6 grow">
          <div className="flex w-12 h-12 shrink-0">
            <img src={logo} alt="Bluesky" className="object-contain w-full h-full" />
          </div>
          <div className="flex flex-col">
            <p title="Display Name">{profile.displayName ?? profile.handle ?? 'Bluesky user'}</p>
            {profile.handle && (
              <p title="handle" className="text-muted-foreground">
                @{profile.handle}
              </p>
            )}
            <p title="DID" className="inline-block pt-1 font-mono text-xs text-muted-foreground">
              {profile.did}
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
  disabled?: boolean;
  setSubmitting: (flag: boolean) => void;
  className?: string;
  returnTo?: string;
  /** A design's own button, drawn in place of the default one. */
  button?: LoginButton;
}) {
  const fetcher = useFetcher();
  const action =
    returnTo != null ? `/auth/bluesky?returnTo=${encodeURIComponent(returnTo)}` : '/auth/bluesky';

  useEffect(() => {
    if (fetcher.state !== 'idle') {
      setSubmitting(true);
    } else setSubmitting(false);
  }, [fetcher.state, setSubmitting]);

  const busy = fetcher.state !== 'idle';
  const isDisabled = busy || !!disabled;

  return (
    <fetcher.Form method="post" action={action} aria-disabled={disabled} className="w-full">
      {DesignButton ? (
        <DesignButton type="submit" busy={busy} disabled={isDisabled} />
      ) : (
        <Button
          variant="outline"
          type="submit"
          aria-label="Sign in with Bluesky"
          disabled={isDisabled}
          className={className}
        >
          {busy && <Spinner data-icon="inline-start" />}
          <div className="flex gap-2 justify-center items-center">
            <img src={logo} alt="" width={20} height={20} className="shrink-0" aria-hidden />
            <span style={{ fontWeight: 600, color: 'var(--bluesky-blue, #0085ff)' }}>Bluesky</span>
          </div>
        </Button>
      )}
    </fetcher.Form>
  );
}
