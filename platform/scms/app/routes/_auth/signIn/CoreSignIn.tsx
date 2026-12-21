import type { SignInDesignProps } from '@curvenote/scms-core';
import { cn, ExternalLink, signInLegalLinks } from '@curvenote/scms-core';
import { CurvenoteText } from '@curvenote/icons';
import { CoreSignInForm } from './CoreSignInForm';
import { CORE } from './coreParts';

/**
 * Core, the plain sign-in for Curvenote's open core: the base's own sign-in.
 * The Curvenote logo, "Welcome to Curvenote", a "Continue with …"
 * button for each way in, Curvenote's terms and "Runs on Curvenote", in its own black and white.
 * It reads no visual branding (logo, splash, theme); a deployment can only point the terms and
 * privacy links elsewhere.
 */
export function CoreSignIn({ branding, signIn }: SignInDesignProps) {
  const { termsUrl, privacyUrl, ownLegal } = signInLegalLinks(branding.signIn);
  const whose = ownLegal ? 'the' : 'Curvenote’s';
  return (
    <div
      data-name="sign-in-core"
      className={cn(
        'flex overflow-y-auto flex-col justify-center items-center px-6 py-12 w-full min-h-screen',
        CORE.page,
      )}
    >
      <main className="flex flex-col items-center w-full max-w-[340px]">
        <CurvenoteText size={28} fill="currentColor" className="inline-block shrink-0" />
        <h1 className="mt-10 text-[26px] font-medium tracking-[-0.015em] text-center">
          Welcome to Curvenote
        </h1>
        <div className="mt-8 w-full">
          <CoreSignInForm signIn={signIn} />
        </div>
        <div className={cn('mt-6 text-[11.5px] leading-relaxed text-center', CORE.muted)}>
          By continuing you agree to {whose}
          <div className="flex flex-wrap gap-x-1 justify-center">
            <ExternalLink href={termsUrl}>Terms of Service</ExternalLink>
            <span>and</span>
            <span>
              <ExternalLink href={privacyUrl}>Privacy Policy</ExternalLink>.
            </span>
          </div>
        </div>
        <ExternalLink
          href="https://curvenote.com"
          className={cn(
            'inline-flex gap-1.5 items-center mt-10 text-[12px] leading-none no-underline',
            CORE.poweredBy,
          )}
        >
          <span>Runs on</span>
          <span className={cn('inline-flex', CORE.poweredByMark)}>
            <CurvenoteText size={13} fill="currentColor" className="inline-block shrink-0" />
          </span>
        </ExternalLink>
      </main>
    </div>
  );
}
