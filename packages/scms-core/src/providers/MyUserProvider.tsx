import { createContext, useEffect, useContext, useState } from 'react';
import type { MyUserDTO } from '@curvenote/common';

export type MyUserWithAccountsDTO = MyUserDTO & {
  linkedAccounts?: Array<{
    id: string;
    provider: string;
    idAtProvider: string | null;
    email: string | null;
    profile: any;
    pending: boolean;
    date_linked: string | null;
  }>;
  /** The profile photo's address, when they have one. */
  avatar?: string | null;
  /** Roles assigned to the user on top of their system role. */
  roles?: Array<{
    name: string;
    title: string;
    description: string;
  }>;
  /**
   * True while the server's general scope mode is `bypass` and the user holds system:admin:
   * `clientHasScope` then passes every scope, as the server does.
   */
  admin_bypass?: boolean;
  /**
   * The server's site mode (`api.authzEnforce.site`): how `clientHasScope` answers a question
   * about one site, as `userHasSiteScope` on the server does.
   */
  site_mode?: 'bypass' | 'scopes';
};

export type MyUser = MyUserWithAccountsDTO & {
  avatar: string;
  scopes: string[];
};

type MyUserContextType = { user: MyUser | null };

const MyUserContext = createContext<MyUserContextType | undefined>(undefined);

export function MyUserProvider({
  children,
  user,
  scopes,
}: {
  children: React.ReactNode;
  user: MyUserWithAccountsDTO | null;
  scopes: string[] | null;
}) {
  const [myUser, setMyUser] = useState<MyUser | null>(null);

  useEffect(() => {
    if (!user) return;
    setMyUser({
      ...user,
      avatar: user.avatar ?? '',
      scopes: scopes ?? [],
    });
  }, [user]);

  return <MyUserContext.Provider value={{ user: myUser }}>{children}</MyUserContext.Provider>;
}

export function useMyUser() {
  const context = useContext(MyUserContext);
  if (context === undefined) {
    throw new Error('useMyUser must be used within a MyUserProvider');
  }
  return context.user;
}
