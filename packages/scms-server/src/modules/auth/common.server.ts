import { getPrismaClient } from '../../backend/prisma.server.js';
import { formatDate } from '@curvenote/common';
import { httpError } from '@curvenote/scms-core/server';
import { uuidv7 } from 'uuidv7';
import type { UserInfo, UserRecord } from 'firebase-admin/auth';
import { redirect } from 'react-router';
import type { AuthenticatedUser, Session, SessionStorage } from '../../session.server.js';
import { $sendSlackNotification, SlackEventType } from '../../backend/services/slack.server.js';
import { sessionStorageFactory } from '../../session.server.js';
import { getServerFirestore } from '../database/firebase/firebase.server.js';
import { randomBytes } from 'node:crypto';
import { safeReturnTo } from './return-to.js';

/**
 * Error thrown when an Editor user already exists.
 */
export class EditorUserExistsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditorUserExistsError';
  }
}

/**
 * Generate a username from an email address.
 * Uses the email prefix, sanitized to lowercase alphanumeric, with 3 random digits appended.
 */
function generateUsernameFromEmail(email: string): string {
  const prefix = email.split('@')[0] || 'user';
  const sanitized = prefix.toLowerCase().replace(/[^a-z0-9_]/g, '');
  const base = sanitized.slice(0, 12) || 'user';
  const suffix = Math.floor(100 + Math.random() * 900).toString();
  return `${base}${suffix}`;
}

/**
 * Generate a secure random password for Firebase Auth users.
 * Users can reset this via the "forgot password" flow.
 */
export function generateRandomPassword(): string {
  // Generate 32 random bytes and convert to base64
  return randomBytes(32).toString('base64');
}

/**
 * Get a user by their ID.
 *
 * @param id - The user ID
 * @returns The user record, including linked accounts
 */
export async function dbGetUserById(id: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findUnique({
    where: { id },
    include: {
      linkedAccounts: true,
      roles: {
        include: {
          role: {
            select: {
              name: true,
              scopes: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Delete a pending user and all their linked accounts.
 * This is used when cleaning up invalid pending users (e.g., duplicate account detection).
 * Safety check: Only deletes users that are in pending state.
 *
 * @param userId - The user ID to delete
 * @throws Error if user is not found or not in pending state
 */
export async function dbDeletePendingUser(userId: string): Promise<void> {
  const prisma = await getPrismaClient();
  await prisma.$transaction(async (tx) => {
    // First verify the user exists and is pending
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { pending: true },
    });

    if (!user) {
      throw new Error(`User ${userId} not found`);
    }

    if (!user.pending) {
      throw new Error(`User ${userId} is not pending - cannot delete active user`);
    }

    // Delete linked accounts first (foreign key constraint)
    await tx.userLinkedAccount.deleteMany({
      where: { user_id: userId },
    });
    // Delete the pending user
    await tx.user.delete({
      where: { id: userId },
      select: { id: true },
    });
  });
}

/**
 * Create or update a pending linked account for a user (e.g. before OAuth account linking).
 *
 * @param userId - The user ID
 * @param provider - The provider name (e.g. 'orcid')
 * @returns The upserted linked account record
 */
export async function dbUpsertPendingLinkedAccount(userId: string, provider: string) {
  const prisma = await getPrismaClient();
  const timestamp = formatDate();
  const existing = await dbFindProviderLinkedAccount(userId, provider);
  if (existing) {
    return prisma.userLinkedAccount.update({
      where: { id: existing.id },
      data: { date_modified: timestamp, date_linked: null, pending: true },
    });
  }
  return prisma.userLinkedAccount.create({
    data: {
      id: uuidv7(),
      date_created: timestamp,
      date_modified: timestamp,
      date_linked: null,
      user_id: userId,
      provider,
      pending: true,
    },
  });
}

/**
 * The user's linked account for a provider other than email. Writes look it up first rather than
 * upserting: `uniqueProviderUserId` is a partial unique index (every provider but email), and
 * Postgres can't match an upsert's `ON CONFLICT` to it.
 */
async function dbFindProviderLinkedAccount(userId: string, provider: string) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.findUnique({
    where: { uniqueProviderUserId: { user_id: userId, provider } },
    select: { id: true },
  });
}

/**
 * Get a user by their linked account.
 *
 * @param provider - The provider name (e.g., 'okta')
 * @param idAtProvider - The ID of the user at the provider
 * @returns The user record, including linked accounts
 */
export async function dbGetUserByLinkedAccount(provider: string, idAtProvider: string) {
  const prisma = await getPrismaClient();
  return prisma.user.findFirst({
    where: {
      linkedAccounts: {
        some: {
          provider,
          idAtProvider,
          pending: false,
        },
      },
    },
    include: {
      linkedAccounts: {
        where: {
          provider,
          idAtProvider,
        },
      },
      roles: {
        include: {
          role: {
            select: {
              name: true,
              scopes: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Get a user by their email addresses.
 *
 * @param emails - The user's email addresses
 * @returns The user record, including linked accounts
 */
export async function dbGetUserByEmails(emails: string[]) {
  const prisma = await getPrismaClient();
  return prisma.user.findFirst({
    where: {
      email: {
        in: emails,
      },
    },
    include: {
      linkedAccounts: true,
    },
  });
}

/**
 *  Create a new user and linked account in a single transaction.
 *  The linked account is the primary provider.
 *
 * @param id - The user id, if not provided a new id will be generated using uuidv7 (default)
 * @param email - The user's email address
 * @param username - The user's username
 * @param primaryProvider - The provider of the linked account
 * @param displayName - The user's display name
 * @param profile - The profile data from the linked account
 * @param editorUserNoPendingOverride - If true, creates the user without pending status (default: false).
 *   This is used when provisioning users from the editor API who should bypass the pending state.
 *   NOTE: This parameter will likely be removed once we have closer and editor integrations.
 * @returns The new user record
 */
export async function dbCreateUserWithPrimaryLinkedAccount<
  T extends { id?: string; uid?: string },
>({
  id,
  email,
  username,
  primaryProvider,
  displayName,
  profile,
  editorUserNoPendingOverride = false,
}: {
  id?: string;
  email?: string;
  username?: string;
  primaryProvider: string;
  displayName?: string;
  profile: T;
  editorUserNoPendingOverride?: boolean;
}) {
  const prisma = await getPrismaClient();
  const timestamp = formatDate();

  const data = editorUserNoPendingOverride
    ? {
        signup: {
          completedAt: timestamp,
          status: 'completed',
          skipReason: 'editor_api',
          steps: {
            agreement: {
              type: 'agreement',
              completed: true,
              accepted: true,
              completedAt: timestamp,
            },
          },
        },
      }
    : { signup: {} };

  return prisma.user.create({
    data: {
      id: id ?? uuidv7(),
      date_created: timestamp,
      date_modified: timestamp,
      email,
      username,
      display_name: displayName,
      system_role: 'USER',
      primaryProvider,
      pending: editorUserNoPendingOverride ? false : true, // this function create new users, who by definition are pending unless we are provisioning a user from the editor API
      ready_for_approval: false,
      data,
      linkedAccounts: {
        create: [
          {
            id: uuidv7(),
            date_created: timestamp,
            date_modified: timestamp,
            date_linked: timestamp,
            provider: primaryProvider,
            idAtProvider: profile?.id ?? profile?.uid ?? 'invalid',
            email: email,
            profile: profile,
            pending: false,
          },
        ],
      },
    },
    include: {
      linkedAccounts: true,
      site_roles: {
        include: {
          site: {
            select: {
              id: true,
              name: true,
              title: true,
            },
          },
        },
      },
      work_roles: true,
      roles: {
        include: {
          role: true,
        },
      },
    },
  });
}

/**
 *  Create a new user record in the database.
 *
 * @param id - The user id, if not provided a new id will be generated using uuidv7 (default)
 * @param email - The user's email address
 * @param primaryProvider - The provider of the linked account
 * @param displayName - The user's display name
 * @param pending - Whether the user is in pending state for signup flow (default: false)
 * @param readyForApproval - Whether the user is ready for approval (default: false)
 * @param signupData - JSONB data for signup flow progress (default: null)
 * @returns The new user record
 */
export async function dbCreateUser({
  id,
  email,
  username,
  primaryProvider,
  displayName,
  pending = false,
  readyForApproval = false,
  signupData = null,
  externalTimestamp,
}: {
  id?: string;
  email?: string;
  username?: string;
  primaryProvider?: string;
  displayName?: string;
  pending?: boolean;
  readyForApproval?: boolean;
  signupData?: any;
  externalTimestamp?: string;
}) {
  const prisma = await getPrismaClient();
  const timestamp = externalTimestamp ?? new Date().toISOString();
  return prisma.user.create({
    data: {
      id: id ?? uuidv7(),
      // use a single timestamp for created and modified
      date_created: timestamp,
      date_modified: timestamp,
      email,
      username,
      display_name: displayName,
      system_role: 'USER',
      primaryProvider,
      pending,
      ready_for_approval: readyForApproval,
      data: { signup: signupData },
    },
    include: {
      linkedAccounts: true,
      site_roles: {
        include: {
          site: {
            select: {
              id: true,
              name: true,
              title: true,
            },
          },
        },
      },
      work_roles: true,
      roles: {
        include: {
          role: true,
        },
      },
    },
  });
}

/**
 * Upsert a fully linked (not pending) user linked account in the database.
 * If the linked account already exists, update the profile.
 * If the linked account does not exist, create a new record.
 *
 * @param data - The data for the linked account
 * @param data.userId - The user ID
 * @param data.provider - The provider name (e.g., 'okta')
 * @param data.idAtProvider - The ID of the user at the provider
 * @param data.email - The email address of the user
 * @param data.profile - The profile data from the provider
 * @returns The upserted user linked account record
 */
export async function dbUpsertLinkedUserLinkedAccount(
  provider: string,
  userId: string,
  data: {
    idAtProvider: string;
    email?: string;
    profile: any;
  },
) {
  const prisma = await getPrismaClient();
  const timestamp = formatDate();

  const existing = await dbFindProviderLinkedAccount(userId, provider);
  if (existing) {
    return prisma.userLinkedAccount.update({
      where: { id: existing.id },
      // Update the profile when the record exists.
      data: { profile: data.profile, date_modified: timestamp },
    });
  }
  return prisma.userLinkedAccount.create({
    data: {
      id: uuidv7(),
      pending: false,
      date_created: timestamp,
      date_modified: timestamp,
      date_linked: timestamp,
      provider,
      user_id: userId,
      idAtProvider: data.idAtProvider,
      email: data.email,
      profile: data.profile,
    },
  });
}

/**
 * Update a pending user linked account in the database.
 *
 * @param data - The data for the linked account
 * @param data.userId - The user ID
 * @param data.provider - The provider name (e.g., 'okta')
 * @param data.idAtProvider - The ID of the user at the provider
 * @param data.email - The email address of the user
 * @param data.profile - The profile data from the provider
 * @returns The updated user linked account record
 */
export async function dbCompleteLinkForPendingUserLinkedAccount(
  id: string,
  data: {
    idAtProvider: string;
    email?: string;
    profile: Record<string, any>;
  },
) {
  const prisma = await getPrismaClient();
  const timestamp = formatDate();

  return prisma.userLinkedAccount.update({
    where: { id },
    data: {
      pending: false,
      date_modified: timestamp,
      date_linked: timestamp,
      idAtProvider: data.idAtProvider,
      email: data.email,
      profile: data.profile, // Update the profile when the record exists
    },
  });
}

/**
 * Update a user record in the database.
 *
 * @param userId - The user ID
 * @param data - The data to update
 * @returns The updated user record
 */
export async function dbUpdateUser(userId: string, data: { primaryProvider: string }) {
  const prisma = await getPrismaClient();
  return prisma.user.update({
    where: {
      id: userId,
    },
    data: { ...data, date_modified: new Date().toISOString() },
  });
}

/**
 * The session user with the user's current session version and the time they signed in, for
 * `session.set('user', ...)`. Every sign-in goes through this, or a session started after a "sign
 * out everywhere" would be refused straight away.
 */
export async function withSessionVersion<T extends AuthenticatedUser>(user: T): Promise<T> {
  const prisma = await getPrismaClient();
  const dbUser = await prisma.user.findUnique({
    where: { id: user.userId },
    select: { session_version: true },
  });
  return {
    ...user,
    sessionVersion: dbUser?.session_version ?? 0,
    signedInAt: new Date().toISOString(),
  };
}

/**
 * Sign a user out everywhere: every session cookie they hold stops working on its next request.
 *
 * @returns The new session version, for re-stamping the session that asked for it
 */
export async function dbBumpSessionVersion(userId: string): Promise<number> {
  const prisma = await getPrismaClient();
  const { session_version } = await prisma.user.update({
    where: { id: userId },
    data: { session_version: { increment: 1 }, date_modified: formatDate() },
    select: { session_version: true },
  });
  return session_version;
}

/**
 * Signs out every other session this user has, and keeps the one that asked: returns the
 * Set-Cookie header that re-stamps it with the new session version. For a change to how the user
 * signs in.
 */
export async function signOutOtherSessions(request: Request, userId: string) {
  const sessionVersion = await dbBumpSessionVersion(userId);
  const storage = await sessionStorageFactory();
  const session = await storage.getSession(request.headers.get('Cookie'));
  const user = session.get('user');
  if (user) session.set('user', { ...user, sessionVersion });
  return { 'Set-Cookie': await storage.commitSession(session) };
}

/**
 * Update the profile of a user linked account.
 *
 * @param linkedAccountId - The linked account ID
 * @param profile - The profile data to update
 * @returns The updated user linked account record
 */
export async function dbUpdateUserLinkedAccountProfile(
  linkedAccountId: string,
  profile: Record<string, any>,
) {
  const prisma = await getPrismaClient();
  return prisma.userLinkedAccount.update({
    where: {
      id: linkedAccountId,
    },
    data: {
      date_modified: formatDate(),
      profile: profile,
    },
  });
}

/**
 * Assert that a user has a linked account with the specified provider.
 *
 * @param provider - The provider name (e.g., 'okta')
 * @param user - The user record
 * @throws If the user does not have a linked account with the specified provider
 */
export function assertLinkedAccount(
  provider: string,
  user: Awaited<ReturnType<typeof dbGetUserById>>,
) {
  const account = user?.linkedAccounts?.find((i) => i.provider === provider);
  if (!account) {
    throw httpError(
      500,
      `Validated a linked account but account details not present for ${provider}`,
    );
  }
  return account;
}

export function getProviderDisplayName(provider: string | null | undefined): string | null {
  if (!provider) return null;
  switch (provider) {
    case 'google':
      return 'Google';
    case 'github':
      return 'GitHub';
    case 'orcid':
      return 'ORCID';
    case 'okta':
      return 'Okta';
    case 'firebase':
      return 'Google';
    case 'firebase-email':
      return 'Email and password';
    default: {
      const trimmed = String(provider).trim();
      if (!trimmed) return null;
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }
  }
}

/**
 * Generate a failure redirect URL.
 *
 * @param provider - The provider name (e.g., 'okta')
 * @param error - The error object
 * @returns The failure redirect URL
 */
export function failureRedirectUrl({
  provider,
  error,
  status,
  message,
}: {
  provider: string;
  error?: any;
  status?: number;
  message?: string;
}) {
  const params = new URLSearchParams();
  params.set('error', 'true');
  params.set('provider', provider);
  const statusCode = error?.status ?? status ?? 401;
  params.set('status', String(statusCode));
  const safeMessage =
    message ?? error?.message ?? 'Unable to authenticate. Please try again or contact support.';
  params.set('message', safeMessage);
  return `/auth-error?${params.toString()}`;
}

/**
 * Create a user document in the Editor Firestore database.
 *
 * @param uid - The Firebase Auth UID (document ID)
 * @param email - The user's email address
 * @param displayName - The user's display name
 * @param emailVerified - Whether the email is verified
 * @throws If the user already exists (by uid or email) or cannot be created
 */
export async function createEditorUser(
  uid: string,
  data: {
    email: string;
    displayName?: string;
    emailVerified?: boolean;
    orcid?: string;
  },
) {
  const firestore = await getServerFirestore();
  const usersCollection = firestore.collection('users');
  const userRef = usersCollection.doc(uid);

  // Check if user already exists by UID
  const existingUser = await userRef.get();
  if (existingUser.exists) {
    console.log(`Editor user already exists (uid): ${uid}`);
    throw new EditorUserExistsError('Editor user already exists (uid)');
  }

  // Check if user already exists by email
  const emailQuery = await usersCollection.where('email', '==', data.email).limit(1).get();
  if (!emailQuery.empty) {
    console.log(`Editor user already exists (email): ${data.email}`);
    throw new EditorUserExistsError('Editor user already exists (email)');
  }

  let username = generateUsernameFromEmail(data.email);
  let attempts = 0;
  const maxAttempts = 10;
  while (attempts < maxAttempts) {
    const usernameQuery = await usersCollection.where('username', '==', username).limit(1).get();
    if (usernameQuery.empty) {
      break; // Username is available
    }
    // Try a new username
    username = generateUsernameFromEmail(data.email);
    attempts++;
  }
  if (attempts >= maxAttempts) {
    throw new Error('Failed to generate unique username after max attempts');
  }

  const date = new Date().toISOString();
  const userData = {
    kind: 'User',
    entitlements: 0,
    plan: 'Community',
    start_date: null,
    expiry_date: null,
    customer_id: null,
    subscription_id: null,
    notify_pending: false,
    notify_last_email: null,
    username,
    accept_terms: false,
    display_name: data.displayName ?? '',
    email: data.email,
    email_verified: data.emailVerified ?? false,
    photo: '',
    banner: null,
    date_terms: {},
    date_created: date,
    date_modified: date,
    bio: '',
    location: '',
    affiliation: '',
    website: '',
    github: '',
    twitter: '',
    orcid: data.orcid ?? '',
    sso: {},
  };

  await userRef.set(userData);
  console.log(`Created Editor user: ${uid} (${data.email}, @${username})`);
  return { username, displayName: data.displayName, email: data.email };
}

/**
 * Provision a new SCMS user, optionally looking up profile data from Editor API.
 *
 * If user exists in Editor API, creates SCMS user with Editor profile data and marks signup flow as complete.
 * If user does NOT exist in Editor API, creates pending SCMS user with signup flow required.
 *
 * @param config - The application configuration
 * @param data - The user data
 * @param providerData - The provider data
 * @returns The new user record
 */
export async function provisionNewUserFromEditorAPI(
  config: AppConfig,
  data: {
    uid: string;
    email: string;
    displayName: string;
    provider?: string;
  },
  providerData?: UserInfo | UserRecord, // TODO generalize and use this provision in all modules
) {
  const { uid, email, provider, displayName } = data;

  // we need to call back to the editorApi to get the user's profile
  const resp = await fetch(`${config.api.editorApiUrl}/users/${uid}`);

  // Try to get user profile from Editor API
  let editorUserProfile: { username?: string; displayName?: string; email?: string } | undefined;
  if (resp.ok) {
    editorUserProfile = await resp.json();
  } else {
    console.info(`User not found (Editor API) ${resp.status} ${resp.statusText}`);
    // User doesn't exist in Editor API - will go through signup flow
    // Editor user creation will be handled in completeSignupFlow
  }

  // Always create SCMS user, whether or not they exist in Editor API
  let user: Awaited<ReturnType<typeof dbCreateUser>>;

  // For Google login via Firebase, create a Google-linked user
  if (providerData && data.provider === 'google') {
    user = await dbCreateUserWithPrimaryLinkedAccount<Exclude<typeof providerData, undefined>>({
      id: uid,
      email,
      username: editorUserProfile?.username,
      displayName: editorUserProfile?.displayName ?? displayName,
      primaryProvider: 'google',
      profile: providerData,
      // Only skip signup flow if user was found in Editor API (existing user)
      editorUserNoPendingOverride: !!editorUserProfile,
    });
  } else {
    // Email/password login - create non-linked user
    const timestamp = new Date().toISOString();
    user = await dbCreateUser({
      id: uid,
      email: email,
      username: editorUserProfile?.username,
      displayName: editorUserProfile?.displayName ?? displayName,
      primaryProvider: provider,
      // Only skip signup flow if user was found in Editor API
      pending: !editorUserProfile,
      readyForApproval: false,
      signupData: editorUserProfile
        ? {
            completedAt: timestamp,
            status: 'completed',
            skipReason: 'editor_api',
            steps: {
              agreement: {
                type: 'agreement',
                completed: true,
                accepted: true,
                completedAt: timestamp,
              },
            },
          }
        : {
            completedAt: timestamp,
            status: 'in_progress',
          },
    });
  }
  await $sendSlackNotification(
    {
      eventType: SlackEventType.USER_CREATED,
      message: `New user${user.username ? ` *${user.username}*` : ''} provisioned${provider ? ` via ${provider}` : ''}${editorUserProfile ? '' : ' (new Firebase user)'}`,
      user,
      metadata: {
        provider,
        username: editorUserProfile?.username,
        displayName: editorUserProfile?.displayName ?? displayName,
        isExistingEditorUser: !!editorUserProfile,
      },
    },
    config.api?.slack,
  );
  return user;
}

/**
 * Handle account linking.
 *
 * @param provider - The provider name (e.g., 'okta')
 * @param sessionUser - The authenticated user
 * @param profile - The profile data from the provider
 * @param opts - Additional options
 * @param opts.defaultToPrimary - True to set the linked account as the primary provider
 * @throws If the user is not logged in
 * @throws If the user does not have a pending linked account
 * @throws If the link request is not recent
 */
export async function handleAccountLinking(
  provider: string,
  sessionUser: AuthenticatedUser,
  data: { idAtProvider: string; email?: string; profile: Record<string, any> },
  opts?: { defaultToPrimary?: boolean },
) {
  const { idAtProvider, email, profile } = data;
  // if we are logged in (via session cookie), then we are attempting to link a an account
  if (sessionUser) {
    // and if my user has a pending linked google account, we'll allow it
    const dbUser = await dbGetUserById(sessionUser.userId);
    if (!dbUser) {
      throw httpError(500, `User not found while linking ${provider} account`);
    }
    const linkedAccount = dbUser?.linkedAccounts.find((account) => account.provider === provider);
    if (linkedAccount?.pending) {
      // finalise the linked account
      await dbCompleteLinkForPendingUserLinkedAccount(linkedAccount.id, {
        idAtProvider,
        email,
        profile,
      });
      if (opts?.defaultToPrimary && dbUser.primaryProvider == null) {
        await dbUpdateUser(dbUser.id, { primaryProvider: provider });
      }
      console.log(
        `${provider} provider - updated pending linked account (${dbUser?.id}, ${data.idAtProvider})`,
      );
      return dbUser;
    }
  }
  throw redirect(`/link-accounts?provider=${provider}`);
}

/**
 * Handle callback errors without catching redirects.
 *
 * @param errorOrRedirect - The error or redirect object
 * @throws If the error is a redirect
 */
export function handleCallbackErrorsWithoutCatchingRedirects(
  provider: string,
  errorOrRedirect: any,
): never {
  if (errorOrRedirect.status === 302) throw errorOrRedirect;
  const searchParams = new URLSearchParams();
  searchParams.set('error', 'true');
  searchParams.set('provider', provider);
  searchParams.set(
    'message',
    errorOrRedirect.message ?? errorOrRedirect.statusText ?? 'No error message provided',
  );
  if (errorOrRedirect.status) searchParams.set('status', errorOrRedirect.status);
  throw redirect(`/auth-error?${searchParams.toString()}`);
}

/**
 * Helper to handle returnTo functionality in auth actions.
 * Stores returnTo in session and intercepts the OAuth redirect to include the updated session cookie.
 *
 * @param request - The incoming request
 * @param authenticateFn - The authenticate function to call
 * @returns Never returns normally, always throws a redirect
 */
export async function handleAuthWithReturnTo(
  request: Request,
  authenticateFn: () => Promise<any>,
): Promise<never> {
  const sessionStorage = await sessionStorageFactory();
  const session = await sessionStorage.getSession(request.headers.get('Cookie'));

  // Store returnTo URL from query string if provided
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'));

  if (returnTo) {
    session.set('returnTo', returnTo);
    const setCookieHeader = await sessionStorage.commitSession(session);

    // Catch the redirect from authenticate and add the session cookie
    try {
      await authenticateFn();
    } catch (response) {
      // authenticate throws a redirect response
      if (response instanceof Response) {
        // Clone the response and add our session cookie
        throw new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: {
            ...Object.fromEntries(response.headers.entries()),
            'Set-Cookie': setCookieHeader,
          },
        });
      }
      throw response;
    }
  } else {
    await authenticateFn();
  }

  // This should never be reached as authenticate always throws
  throw new Error('Unexpected: authenticate did not throw');
}

/**
 * Helper to handle returnTo redirect in auth callbacks.
 * Checks for returnTo in session and redirects if present.
 *
 * @param session - The session object
 * @param sessionStorage - The session storage
 * @param headers - The headers object to append cookies to
 * @returns The returnTo URL if found, null otherwise
 */
export async function getReturnToUrl(
  session: Session,
  sessionStorage: SessionStorage,
  headers: Headers,
): Promise<string | null> {
  const returnTo = session.get('returnTo');
  if (returnTo) {
    session.unset('returnTo');
    headers.append('Set-Cookie', await sessionStorage.commitSession(session));
    return safeReturnTo(returnTo);
  }
  return null;
}
