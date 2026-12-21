import { useFetcher } from 'react-router';
import type { LoginButton } from '../types.js';
import { useEffect } from 'react';
import { ProfileContentLayout } from '../common.js';
import type { GitHubProfile } from './types.js';
import { GithubIcon } from '@scienceicons/react/24/solid';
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
    <div className={`flex items-center space-x-2 ${className ?? ''}`}>
      <GithubIcon style={{ width: size ?? 20, height: size ?? 20 }} />
      {showName && <span>GitHub</span>}
    </div>
  );
}

export function ProfileCardContent({
  profile,
  children,
}: React.PropsWithChildren<{ profile: GitHubProfile }>) {
  return (
    <ProfileContentLayout
      content={
        <div className="flex items-center space-x-6 grow">
          <GithubIcon className="flex-shrink-0 w-12 h-12" />
          <div className="flex flex-col">
            <p title="Display Name">{profile.name ?? profile.login}</p>
            <p title="email">{profile.email ?? '—'}</p>
            <p
              title="GitHub login"
              className="inline-block pt-1 font-mono text-xs text-muted-foreground"
            >
              @{profile.login}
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
    returnTo != null ? `/auth/github?returnTo=${encodeURIComponent(returnTo)}` : '/auth/github';

  useEffect(() => {
    if (fetcher.state !== 'idle') {
      setSubmitting(true);
    } else {
      setSubmitting(false);
    }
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
          aria-label="Sign in with GitHub"
          disabled={isDisabled}
          className={className}
        >
          {busy && <Spinner data-icon="inline-start" />}
          <span className="inline-flex items-center whitespace-nowrap">
            <GithubIcon className="mr-1.5 w-5 h-5 shrink-0" />
            GitHub
          </span>
        </Button>
      )}
    </fetcher.Form>
  );
}
