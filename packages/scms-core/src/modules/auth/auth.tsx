import { Badge, ProfileCardContent, LoginUI } from './google/ui.js';
import {
  FirebaseEmailBadge,
  ProfileCardContent as FirebaseMailProfileCardContent,
  FirebasePasswordLoginUI,
} from './firebase/ui.js';
import {
  Badge as OktaBadge,
  ProfileCardContent as OktaProfileCardContent,
  LoginUI as OktaLoginUI,
} from './okta/ui.js';
import {
  Badge as ORCIDBadge,
  ProfileCardContent as ORCIDProfileCardContent,
  LoginUI as ORCIDLoginUI,
} from './orcid/ui.js';
import {
  Badge as GitHubBadge,
  ProfileCardContent as GitHubProfileCardContent,
  LoginUI as GitHubLoginUI,
} from './github/ui.js';
import {
  Badge as BlueskyBadge,
  ProfileCardContent as BlueskyProfileCardContent,
  LoginUI as BlueskyLoginUI,
} from './bluesky/ui.js';
import {
  Badge as EmailBadge,
  ProfileCardContent as EmailProfileCardContent,
  LoginUI as EmailLoginUI,
} from './email/ui.js';
import type { FirebaseProfile } from './firebase/types.js';
import type { OktaProfile } from '@curvenote/remix-auth-okta';
import type { BlueskyProfile } from './bluesky/types.js';
import type { EmailProfile } from './email/types.js';

export function ProviderBadge({ provider, ...props }: { provider: string }) {
  switch (provider) {
    case 'google':
      return <Badge {...props} />;
    case 'firebase-email':
      return <FirebaseEmailBadge {...props} />;
    case 'github':
      return <GitHubBadge {...props} />;
    case 'okta':
      return <OktaBadge {...props} />;
    case 'orcid':
      return <ORCIDBadge {...props} />;
    case 'bluesky':
      return <BlueskyBadge {...props} />;
    case 'email':
      return <EmailBadge {...props} />;
    default:
      return <div className="capitalize">{provider}</div>;
  }
}

type ORCIDProfile = any;

export type AuthProviderComponents = {
  Badge: React.FC<{ className?: string; size?: number; showName?: boolean }>;
  ProfileCardContent: React.FC<{
    profile: FirebaseProfile | OktaProfile | ORCIDProfile | BlueskyProfile | EmailProfile;
    children: React.ReactNode;
  }>;
  LoginUI: React.FC<{
    disabled: boolean;
    setSubmitting: (flag: boolean) => void;
    className?: string;
    returnTo?: string;
  }>;
};

export const AuthComponentMap: Record<string, AuthProviderComponents> = {
  google: {
    Badge,
    ProfileCardContent,
    LoginUI,
  },
  'firebase-email': {
    Badge: FirebaseEmailBadge,
    ProfileCardContent: FirebaseMailProfileCardContent,
    LoginUI: FirebasePasswordLoginUI,
  },
  okta: {
    Badge: OktaBadge,
    ProfileCardContent: OktaProfileCardContent,
    LoginUI: OktaLoginUI,
  },
  orcid: {
    Badge: ORCIDBadge,
    ProfileCardContent: ORCIDProfileCardContent,
    LoginUI: ORCIDLoginUI,
  },
  github: {
    Badge: GitHubBadge,
    ProfileCardContent: GitHubProfileCardContent,
    LoginUI: GitHubLoginUI,
  },
  bluesky: {
    Badge: BlueskyBadge,
    ProfileCardContent: BlueskyProfileCardContent,
    LoginUI: BlueskyLoginUI,
  },
  email: {
    Badge: EmailBadge,
    ProfileCardContent: EmailProfileCardContent,
    LoginUI: EmailLoginUI,
  },
};
