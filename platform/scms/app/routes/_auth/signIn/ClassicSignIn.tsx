import type { SignInDesignProps } from '@curvenote/scms-core';
import { AuthFrame } from '../AuthFrame';
import { ClassicSignInForm } from './ClassicSignInForm';

/**
 * Classic: the sign-in from before designs, kept so a deployment with its own logo, title and
 * splash looks the same until it moves to a design (`app.branding.signIn.design: classic`).
 */
export function ClassicSignIn({ signIn }: SignInDesignProps) {
  return (
    <AuthFrame>
      <div className="flex flex-col justify-center px-4 py-12 space-y-10">
        <ClassicSignInForm signIn={signIn} />
      </div>
    </AuthFrame>
  );
}
