import type { FirebaseClientSideSafeOptions } from './firebase/types.js';
import type { GitHubClientSideSafeOptions } from './github/types.js';
import type { GoogleClientSideSafeOptions } from './google/types.js';
import type { OKTAClientSideSafeOptions } from './okta/types.js';
import type { ORCIDClientSideSafeOptions } from './orcid/types.js';
import type { BlueskyClientSideSafeOptions } from './bluesky/types.js';
import type { EmailClientSideSafeOptions } from './email/types.js';

export type AuthProvider =
  'firebase' | 'google' | 'okta' | 'orcid' | 'github' | 'bluesky' | 'email';

export type ClientSideSafeAuthOptions =
  | FirebaseClientSideSafeOptions
  | GitHubClientSideSafeOptions
  | GoogleClientSideSafeOptions
  | OKTAClientSideSafeOptions
  | ORCIDClientSideSafeOptions
  | BlueskyClientSideSafeOptions
  | EmailClientSideSafeOptions;

/**
 * What a provider's sign-in button is given when a sign-in design draws its own (a LoginUI's
 * `button` prop). The LoginUI keeps the form, the POST and any popup; the button only draws.
 */
export type LoginButtonProps = {
  /** `submit` inside the provider's form, or `button` with `onClick` (Firebase's Google popup). */
  type: 'submit' | 'button';
  onClick?: () => void;
  /** This provider is signing in. */
  busy: boolean;
  /** The button can't be pressed: this provider or another is signing in. */
  disabled: boolean;
};

/** A design's own button for one provider. */
export type LoginButton = React.ComponentType<LoginButtonProps>;
