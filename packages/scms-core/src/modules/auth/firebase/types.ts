/**
 * Options that are safe to pass to the client side
 */
export interface FirebaseClientSideSafeOptions {
  provider: 'firebase';
  displayName?: string;
  actionTitle?: string;
  /** Whether the email and password form is offered; false hides it. */
  passwordLogin?: boolean;
  allowLinking?: false;
  provisionNewUser?: boolean;
  createEditorUser?: boolean;
  allowLogin?: boolean;
  adminLogin?: boolean;
}

export type FirebaseProfile = {
  uid: string;
  name: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  photoURL: string;
  idToken?: string;
};
