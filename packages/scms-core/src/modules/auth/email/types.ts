export interface EmailClientSideSafeOptions {
  provider: 'email';
  displayName?: string;
  allowLogin?: boolean;
  allowLinking?: boolean;
  provisionNewUser?: boolean;
  adminLogin?: boolean;
}

/** What an `email` linked account stores: the address it signs in with. */
export interface EmailProfile {
  id: string;
  email: string;
}
