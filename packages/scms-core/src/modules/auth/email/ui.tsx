import { useFetcher } from 'react-router';
import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { ProfileContentLayout } from '../common.js';
import { cn } from '../../../utils/cn.js';
import {
  Button,
  CodeField,
  Dialog,
  DialogContent,
  DialogTitle,
  TextField,
} from '../../../components/ui/index.js';
import { Spinner } from '@curvenote/design/spinner';
import { useDeploymentConfig } from '../../../providers/DeploymentProvider.js';
import type { EmailProfile } from './types.js';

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
      <Mail size={size ?? 20} aria-label="Email" />
      {showName && <div>Email</div>}
    </div>
  );
}

export function ProfileCardContent({
  profile,
  children,
}: React.PropsWithChildren<{ profile: EmailProfile }>) {
  return (
    <ProfileContentLayout
      content={
        <div className="flex items-center space-x-6 grow">
          <div className="min-w-[48px]">
            <Mail size={48} strokeWidth={1.25} aria-hidden />
          </div>
          <div className="flex flex-col">
            <p>Sign in with a code sent to</p>
            <p title="email" className="font-medium">
              {profile?.email}
            </p>
          </div>
        </div>
      }
    >
      {children}
    </ProfileContentLayout>
  );
}

const CURVENOTE_ICON = 'https://cdn.curvenote.com/static/site/curvenote/logo-icon-blue.svg';

/**
 * The top of a code dialog: the deployment's icon and name, then a title and a line under it,
 * centered, as the sign-in pages are.
 */
export function BrandHeader({
  title,
  intro,
  brand,
}: {
  title: React.ReactNode;
  intro?: React.ReactNode;
  /** Drawn in place of the deployment's icon and name. */
  brand?: React.ReactNode;
}) {
  const { branding } = useDeploymentConfig();
  const icon = branding?.icon ?? branding?.logo ?? CURVENOTE_ICON;
  return (
    <div className="flex flex-col items-center pb-5 text-center border-b border-border">
      {brand ?? (
        <div className="flex gap-2.5 items-center">
          <img src={icon} alt="" className="object-contain size-6" />
          <span className="font-semibold tracking-tight">{branding?.title ?? 'Curvenote'}</span>
        </div>
      )}
      <h2 className="mt-5 text-xl font-semibold tracking-tight">{title}</h2>
      {intro ? <div className="mt-1.5 text-sm text-muted-foreground">{intro}</div> : null}
    </div>
  );
}

type FormError = { message: string };

/** What a design's own email field and button are given (`LoginUI`'s `fields`). */
export type EmailFieldsProps = {
  /** The field and the button can't be used: sending, or the page turned them off. */
  disabled: boolean;
  /** Sending the code. */
  busy: boolean;
  error?: string;
};

/** How a design dresses the code dialog (`LoginUI`'s `codeDialog`). */
export type CodeDialogLook = {
  /** Drawn at the top in place of the deployment's icon and name. */
  brand?: React.ReactNode;
  /** Classes for the dialog, e.g. colors, or theme variables such as `--primary`. */
  className?: string;
};
type RequestResult = { sent?: boolean; email?: string; error?: FormError };
type CodeResult = { error?: FormError };

/**
 * Sign in with an email code: an address form, then the code in a dialog over it. The email also
 * has a link, which goes to /auth/email/callback instead.
 */
export function LoginUI({
  disabled,
  setSubmitting,
  className,
  returnTo,
  fields: DesignFields,
  codeDialog,
}: {
  disabled: boolean;
  setSubmitting: (flag: boolean) => void;
  className?: string;
  returnTo?: string;
  /**
   * A design's own email field and submit button, drawn inside the form in place of the default
   * ones. The input must be named `email`. The code dialog is the same either way.
   */
  fields?: React.ComponentType<EmailFieldsProps>;
  /** A design's look for the code dialog. */
  codeDialog?: CodeDialogLook;
}) {
  const request = useFetcher<RequestResult>();
  const verify = useFetcher<CodeResult>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const busy = request.state !== 'idle' || verify.state !== 'idle';

  useEffect(() => setSubmitting(busy), [busy]);
  useEffect(() => {
    if (request.state === 'idle' && request.data?.sent && request.data.email) {
      setSentTo(request.data.email);
    }
  }, [request.state, request.data]);

  return (
    <>
      <request.Form method="post" action="/auth/email" className="w-full space-y-2">
        <input type="hidden" name="intent" value="request" />
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        {DesignFields ? (
          <DesignFields
            disabled={(request.state !== 'idle' && !sentTo) || disabled || busy}
            busy={request.state !== 'idle' && !sentTo}
            error={request.data?.error?.message}
          />
        ) : (
          <>
            <TextField
              id="email-sign-in-address"
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@domain.com"
              required
              disabled={disabled}
              error={request.data?.error?.message}
            />
            <Button
              type="submit"
              className={cn('w-full', className)}
              disabled={(request.state !== 'idle' && !sentTo) || disabled || busy}
            >
              {request.state !== 'idle' && !sentTo && <Spinner data-icon="inline-start" />}
              Email me a sign-in code
            </Button>
          </>
        )}
      </request.Form>
      <Dialog open={!!sentTo} onOpenChange={(open) => !open && setSentTo(null)}>
        <DialogContent
          className={cn('sm:max-w-lg', codeDialog?.className)}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogTitle className="sr-only">Check your email</DialogTitle>
          <BrandHeader
            brand={codeDialog?.brand}
            title="Check your email"
            intro={
              <>
                If <span className="text-foreground">{sentTo}</span> can sign in, we’ve sent it a
                6-digit code. It works for 15 minutes.
              </>
            }
          />
          <verify.Form method="post" action="/auth/email" className="space-y-4">
            <input type="hidden" name="intent" value="code" />
            <input type="hidden" name="email" value={sentTo ?? ''} />
            {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
            <CodeField
              label="Sign-in code"
              name="code"
              autoFocus
              disabled={disabled}
              error={verify.data?.error?.message}
              resetKey={verify.data}
            />
            <Button
              type="submit"
              className="w-full"
              disabled={verify.state !== 'idle' || disabled || busy}
            >
              {verify.state !== 'idle' && <Spinner data-icon="inline-start" />}
              Sign in
            </Button>
          </verify.Form>
          <div className="flex justify-between text-sm">
            <Button type="button" variant="link" className="px-0" onClick={() => setSentTo(null)}>
              Use another address
            </Button>
            <request.Form method="post" action="/auth/email">
              <input type="hidden" name="intent" value="request" />
              <input type="hidden" name="email" value={sentTo ?? ''} />
              {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
              <Button type="submit" variant="link" className="px-0" disabled={busy}>
                Send a new code
              </Button>
            </request.Form>
          </div>
          {request.data?.error ? (
            <p className="text-sm text-destructive">{request.data.error.message}</p>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
